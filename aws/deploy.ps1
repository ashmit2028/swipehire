[CmdletBinding(DefaultParameterSetName = 'Deploy')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Package')]
    [switch]$PackageOnly,
    [string]$BundlePath = (Join-Path ([IO.Path]::GetTempPath()) ('swipehire-' + [guid]::NewGuid() + '.zip')),
    [Parameter(Mandatory, ParameterSetName = 'Deploy')][string]$Region,
    [Parameter(Mandatory, ParameterSetName = 'Deploy')][ValidatePattern('^\d{12}$')][string]$AccountId,
    [Parameter(Mandatory, ParameterSetName = 'Deploy')][string]$SiteHost,
    [Parameter(Mandatory, ParameterSetName = 'Deploy')][string]$CertificateArn,
    [Parameter(Mandatory, ParameterSetName = 'Deploy')][string]$PlacementAdminEmail,
    [Parameter(Mandatory, ParameterSetName = 'Deploy')][string]$MailFrom,
    [Parameter(Mandatory, ParameterSetName = 'Deploy')][string]$SmtpSecretArn,
    [Parameter(ParameterSetName = 'Deploy')][string]$Profile,
    [Parameter(ParameterSetName = 'Deploy')][string]$HostedZoneId,
    [Parameter(ParameterSetName = 'Deploy')][string]$AiSecretArn,
    [Parameter(ParameterSetName = 'Deploy')][string]$StackName = 'swipehire',
    [Parameter(ParameterSetName = 'Deploy')][string]$PlatformArn,
    [Parameter(ParameterSetName = 'Deploy')][string]$ExistingBeanstalkApplication,
    [Parameter(ParameterSetName = 'Deploy')][string]$ExistingBeanstalkVersion,
    [Parameter(ParameterSetName = 'Deploy')][switch]$AllowSesSandbox
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$bundle = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BundlePath)

function New-SourceBundle {
    if (Test-Path -LiteralPath $bundle) { throw "Bundle path already exists: $bundle" }
    git -C $project archive --format=zip "--output=$bundle" HEAD -- Dockerfile .dockerignore .platform package.json package-lock.json public server
    if ($LASTEXITCODE -ne 0) { throw 'Could not package the committed application from Git HEAD.' }
}

if ($PackageOnly) {
    New-SourceBundle
    Get-Item -LiteralPath $bundle
    return
}

$aws = (Get-Command aws -CommandType Application).Source
$reuseVersion = [bool]$ExistingBeanstalkApplication
if ($reuseVersion -ne [bool]$ExistingBeanstalkVersion) {
    throw 'Supply both the existing Beanstalk application and version together.'
}
$cli = @('--region', $Region, '--no-cli-pager')
if ($Profile) { $cli += @('--profile', $Profile) }

function Invoke-Aws {
    & $aws @cli @args
    if ($LASTEXITCODE -ne 0) { throw "AWS CLI command failed: $($args[0]) $($args[1])." }
}

$caller = Invoke-Aws sts get-caller-identity --output json | ConvertFrom-Json
if ($caller.Account -ne $AccountId) { throw "AWS CLI is signed in to $($caller.Account); expected $AccountId." }

$certificate = Invoke-Aws acm describe-certificate --certificate-arn $CertificateArn --output json | ConvertFrom-Json
$certificateNames = @($certificate.Certificate.DomainName) + @($certificate.Certificate.SubjectAlternativeNames)
$wildcard = $SiteHost -replace '^[^.]+\.', '*.'
if ($certificate.Certificate.Status -ne 'ISSUED' -or
    ($certificateNames -notcontains $SiteHost -and $certificateNames -notcontains $wildcard)) {
    throw 'An issued ACM certificate in the deployment Region must cover the HTTPS hostname.'
}

$ses = Invoke-Aws sesv2 get-account --output json | ConvertFrom-Json
if (!$ses.SendingEnabled -or (!$ses.ProductionAccessEnabled -and !$AllowSesSandbox)) {
    throw 'SES sending and production access are required. Use -AllowSesSandbox for a verified-address-only test.'
}

function Test-SesAddress {
    param([string]$Address)
    $domain = ($Address -split '@', 2)[1]
    $identities = @($Address, $domain)
    while (($domain -split '\.').Length -gt 2) {
        $domain = ($domain -split '\.', 2)[1]
        $identities += $domain
    }
    $verified = Invoke-Aws ses get-identity-verification-attributes --identities @identities --output json | ConvertFrom-Json
    return $null -ne ($verified.VerificationAttributes.PSObject.Properties.Value |
        Where-Object { $_.VerificationStatus -eq 'Success' } | Select-Object -First 1)
}

if (!(Test-SesAddress $MailFrom)) { throw 'Verify the sender email address or domain in this Region before deploying.' }
if (!$ses.ProductionAccessEnabled -and !(Test-SesAddress $PlacementAdminEmail)) {
    throw 'Verify the placement administrator as an SES recipient before deploying in the sandbox.'
}

Invoke-Aws secretsmanager describe-secret --secret-id $SmtpSecretArn --output json | Out-Null
if ($AiSecretArn) { Invoke-Aws secretsmanager describe-secret --secret-id $AiSecretArn --output json | Out-Null }
if (!$PlatformArn) {
    $platforms = Invoke-Aws elasticbeanstalk list-platform-versions --filters 'Type=PlatformBranchName,Operator==,Values="Docker running on 64bit Amazon Linux 2023"' --output json | ConvertFrom-Json
    $PlatformArn = $platforms.PlatformSummaryList |
        Where-Object { $_.PlatformStatus -eq 'Ready' -and $_.PlatformLifecycleState -eq 'Recommended' } |
        Sort-Object { [version]$_.PlatformVersion } -Descending |
        Select-Object -First 1 -ExpandProperty PlatformArn
    if (!$PlatformArn) { throw 'No recommended Docker AL2023 platform was returned. Supply its ARN with -PlatformArn.' }
}

$template = Join-Path $PSScriptRoot 'swipehire.yaml'
Invoke-Aws cloudformation validate-template --template-body "file://$template" --output json | Out-Null
$createdBundle = $false
try {
    if ($reuseVersion) {
        $versions = Invoke-Aws elasticbeanstalk describe-application-versions --application-name $ExistingBeanstalkApplication --version-labels $ExistingBeanstalkVersion --output json | ConvertFrom-Json
        if ($versions.ApplicationVersions.VersionLabel -notcontains $ExistingBeanstalkVersion) {
            throw 'The staged Beanstalk application version was not found in this account and Region.'
        }
        $source = @("ExistingBeanstalkApplication=$ExistingBeanstalkApplication", "ExistingBeanstalkVersion=$ExistingBeanstalkVersion")
    } else {
        New-SourceBundle
        $createdBundle = $true
        $bucket = (Invoke-Aws elasticbeanstalk create-storage-location --output json | ConvertFrom-Json).S3Bucket
        $hash = (Get-FileHash -LiteralPath $bundle -Algorithm SHA256).Hash.ToLowerInvariant()
        $key = "swipehire/$hash.zip"
        Invoke-Aws s3 cp $bundle "s3://$bucket/$key" --only-show-errors
        $source = @("SourceBucket=$bucket", "SourceKey=$key")
    }

    $parameters = $source + @(
        "PlatformArn=$PlatformArn",
        "SiteHost=$SiteHost", "CertificateArn=$CertificateArn", "HostedZoneId=$HostedZoneId",
        "PlacementAdminEmail=$PlacementAdminEmail", "MailFrom=$MailFrom",
        "SmtpSecretArn=$SmtpSecretArn", "AiSecretArn=$AiSecretArn"
    )
    Invoke-Aws cloudformation deploy --template-file $template --stack-name $StackName --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --parameter-overrides @parameters
    Invoke-Aws cloudformation describe-stacks --stack-name $StackName --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table

    if ($HostedZoneId) {
        $healthUri = "https://$SiteHost/api/health"
        $healthy = $false
        for ($attempt = 0; $attempt -lt 12; $attempt++) {
            try {
                $healthy = (Invoke-RestMethod -Uri $healthUri -TimeoutSec 10).ok -eq $true
                if ($healthy) { break }
            } catch {
                Write-Verbose $_.Exception.Message
            }
            Start-Sleep -Seconds 10
        }
        if (!$healthy) { throw "The stack deployed, but $healthUri did not pass its public health check. Check DNS and Beanstalk events." }
        Write-Output "Verified $healthUri"
    } else {
        Write-Output "Point $SiteHost at the LoadBalancerHost output using a CNAME, then check https://$SiteHost/api/health."
    }
} finally {
    if ($createdBundle) { Remove-Item -LiteralPath $bundle -ErrorAction SilentlyContinue }
}
