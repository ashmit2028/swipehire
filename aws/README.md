# SwipeHire on AWS

## Coursework preview

The browser demo uses sample data stored in each visitor's browser. You can host it on a single EC2 instance through Elastic Beanstalk and give it an AWS-managed HTTPS address through CloudFront. Use the full deployment below for real accounts, a shared database, and email.

Run `./aws/package-preview.ps1` and upload the resulting ZIP to the Elastic Beanstalk application's **Application versions** tab. Launch `aws/preview.yaml` through CloudFormation with that version and a current Docker AL2023 platform ARN. Beanstalk manages the instance's web security group. Once the environment is healthy, update the stack with the environment's Beanstalk DNS name as `PreviewOrigin`. The stack outputs the HTTPS link as `Website`.

## Full deployment

Elastic Beanstalk deploys the app container to one EC2 instance. An Application Load Balancer serves HTTPS using an ACM certificate. RDS MySQL stores users, jobs, chats, and uploaded documents in private subnets and requires TLS connections. S3 stores the deployment ZIP, Secrets Manager stores runtime credentials, SES sends account and placement email, and CloudWatch receives the app and proxy logs.

The app runs one copy of its notification and reminder workers. A deployment can briefly interrupt traffic. The database has seven days of automated backups and CloudFormation takes an RDS snapshot if the stack is deleted or the database is replaced. The stack creates a fresh database. Moving data from a local SQLite database requires a separate migration.

## Before deploying

1. Choose the AWS account, Region, and spending limit. The recurring costs include EC2, RDS, load balancing, public IPv4, storage, secrets, and applicable usage. Check the [AWS Pricing Calculator](https://calculator.aws/) before launching.
2. Sign in to AWS CLI v2 through an authorized IAM identity. The deployment creates a VPC, IAM roles, a database, secrets, and a Beanstalk environment. Confirm your target account with `aws sts get-caller-identity`.
3. Choose a hostname such as `jobs.example.com` and provision an issued [ACM certificate](https://docs.aws.amazon.com/acm/latest/userguide/acm-public-certificates.html) covering it in the deployment Region. Provide its Route 53 public hosted-zone ID for automatic DNS, or add a CNAME with your DNS provider after deployment. Use a subdomain because the stack creates a CNAME.
4. In the same Region, verify the SES sender or its domain, create [SES SMTP credentials](https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html), and save them as a Secrets Manager JSON secret with the keys `username` and `password`. Use the AWS-managed Secrets Manager encryption key. Request [SES production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) to send to arbitrary recipients. For a limited sandbox test, verify both sender and recipient addresses and pass `-AllowSesSandbox`.
5. Choose the placement administrator’s email. The first cloud startup creates this account with a random password and sends no email automatically. The administrator sets their password through **Forgot password** once the app is live.

## Deploy from PowerShell

The script packages committed application files from Git HEAD, checks the account, certificate and SES sending settings, then creates or updates the CloudFormation stack. Run it from a checkout containing the AWS changes.

```powershell
./aws/deploy.ps1 -Profile your-aws-profile -AccountId 123456789012 -Region ap-south-1 `
  -SiteHost jobs.example.com -CertificateArn '<issued ACM certificate ARN>' `
  -HostedZoneId '<public hosted zone ID>' `
  -PlacementAdminEmail 'admin@example.com' -MailFrom 'swipehire@example.com' `
  -SmtpSecretArn '<SES SMTP secret ARN>'
```

Omit `-Profile` to use the current AWS CLI session. Omit `-HostedZoneId` for external DNS. A separately supplied `-AiSecretArn` enables the existing optional Claude cover-letter integration. S3 deployment artifacts and RDS snapshots can incur charges after the environment is removed.

To reuse a source bundle already uploaded in Elastic Beanstalk, pass `-ExistingBeanstalkApplication` and `-ExistingBeanstalkVersion`. When creating the stack in the CloudFormation console, supply the corresponding `ExistingBeanstalkApplication` and `ExistingBeanstalkVersion` template parameters instead of the S3 source parameters.

To build just the source ZIP without contacting AWS, run `./aws/deploy.ps1 -PackageOnly`.

## Verify

1. Open `https://<hostname>/api/health` and expect `{"ok":true}`. The route checks that the application can query RDS.
2. Open the site and request a password reset for the placement administrator. Use the emailed link to set the password and confirm the placement dashboard opens.
3. Register a test student with an authorized university mailbox. Verify the email, upload a sample document, and confirm the placement dashboard can review it.
4. Check the Beanstalk environment health and CloudWatch log streams if startup or delivery fails. In the SES sandbox, delivery succeeds only to verified recipients or simulator addresses.
