# SwipeHire TIET: Live Demo Script (about 8 minutes)

Before you start, open two tabs:
- **App:** https://d2cb4rmw88099b.cloudfront.net (press Ctrl+Shift+R once so you get the latest version)
- **AWS console**, signed in, region **Asia Pacific (Sydney) ap-southeast-2**

Every demo password is `demo1234`. Just click the account name on the login page.

## 1. The problem (30 s)
"Placements at TIET run on spreadsheets and e-mail. Students apply to drives they aren't eligible for, recruiters judge names before skills, and nobody knows the status of an application. SwipeHire fixes that, and it runs entirely on AWS."

## 2. Architecture (1 min)
Show `docs/architecture.png` and walk the path:
User → **CloudFront** (HTTPS, edge cache) → **Elastic Beanstalk** → **EC2 t3.micro** → **Docker/nginx** → `index.html`.
On the side: **CloudFormation** builds it all, **IAM** handles permissions, **S3** stores the app versions and **CloudWatch** holds the logs.

## 3. Cloud console tour (2–3 min)
1. **CloudFormation → Stacks → `swipehire-coursework-preview` → Resources.** "One template created 5 resources: 2 IAM roles, an instance profile, the Beanstalk environment and the CloudFront distribution." Point out the second stack `awseb-…`, which Beanstalk created for its own EC2 and security group.
2. **Elastic Beanstalk → environment `swipe-Prev-…`.** Health **OK**, platform *Docker on Amazon Linux 2023*, running version **coursework-preview-v3**. Open **Events** and show the v3 rollout: "deployed with zero changes to the infrastructure, back to OK in 76 seconds."
3. **CloudFront → `E2L21R715Z3N6D`.** Domain name, price class *all edge locations*, **Behaviors** tab: *Redirect HTTP to HTTPS*. **Invalidations** tab: the `/*` invalidation used after the deploy.
4. Optional: **EC2 → Instances** to show the t3.micro that Beanstalk launched.

## 4. The app (3 min)
1. **Riya Sharma (student).** *Discover* only shows eligible drives, with a match % and missing skills. Swipe right to apply, then hit **Undo** within 10 s. Open *Tracker* to show the stages, the interview with a calendar invite, and two offers.
2. **Kabir Singh (student, CGPA 6.7).** *Hidden from you* explains why most drives are hidden.
3. **Priya Nair (recruiter).** *Candidates* is a **blind review**: no name or photo. Shortlist someone, then open *Pipeline* (test → interview → offer) and the Excel export.
4. **Placement Cell.** *Overview* shows the funnel, placed-by-branch and recruiter reply rates. Also show *Verify CGPA* and *Recruiters* approval.

## 5. Proof it's on AWS (30 s)
Open DevTools → Network → reload → click the document. The response headers show `via: … (CloudFront)`, `x-amz-cf-pop: <edge location>`, `server: nginx` and `x-cache: Hit/Miss from cloudfront`.

## 6. Wrap-up (30 s)
- Infrastructure as code, with a repeatable deploy and an HTTPS CDN, on one low-cost instance.
- The production template (`aws/swipehire.yaml`) adds RDS MySQL, a load balancer, SES, Secrets Manager and Route 53.
- Code is at https://github.com/ashmit2028/swipehire

## If something goes wrong
- **Old page or banner showing:** press Ctrl+Shift+R, or clear the site data.
- **Odd demo data:** clear the site's storage in DevTools → Application → Storage → *Clear site data*, then reload.
- **Site down:** check the Beanstalk health and the Logs tab. The stack must not be deleted before your evaluation.
