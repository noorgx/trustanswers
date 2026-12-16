# Incident Response Plan

## Scope
This plan covers security incidents affecting Northwind Ledger systems or customer data, including unauthorized access, data loss, malware and denial of service.

## On-call
A security on-call rotation covers incidents 24 hours a day, 7 days a week. Alerts from the SIEM, the cloud provider and the bug intake page the on-call engineer.

## Severity levels
- SEV1: confirmed access to customer data or a full outage. Incident commander assigned within 15 minutes.
- SEV2: likely security impact or partial outage. Incident commander assigned within 1 hour.
- SEV3: suspicious activity with no known impact. Triaged within 1 business day.

## Customer notification
If an incident is confirmed to involve a customer's data, Northwind Ledger notifies the affected customer within 48 hours of confirmation. Where Northwind Ledger acts as a processor under GDPR, it notifies the controller without undue delay so the controller can meet its 72-hour regulator deadline. Notices name what happened, the data involved, and the steps taken.

## Evidence and post-incident review
Logs and forensic images are preserved for every SEV1 and SEV2 incident. A blameless post-incident review is written within 10 business days, and its action items are tracked to completion.

## Testing
The plan is tested with a tabletop exercise twice a year. The last exercise, in September 2026, simulated a compromised engineer laptop.
