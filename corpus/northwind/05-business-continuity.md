# Business Continuity and Disaster Recovery

## Architecture
Production runs across three availability zones in each region. Databases run on Amazon Aurora PostgreSQL with a standby replica in a second availability zone and automatic failover.

## Backups
Databases are backed up continuously with point-in-time recovery for 35 days, plus a daily snapshot. Backups are encrypted and copied to a separate AWS account that production engineers cannot delete from. Backups are retained for 35 days.

## Recovery objectives
The recovery point objective (RPO) is 1 hour and the recovery time objective (RTO) is 4 hours for a full regional disaster.

## Testing
A restore from backup is tested every quarter. A full disaster recovery exercise is run every year; the last one, in March 2026, restored production in a clean account in 2 hours 40 minutes.

## Availability
The service level agreement on the Business plan is 99.9% monthly uptime. Current status and incident history are published on the status page.
