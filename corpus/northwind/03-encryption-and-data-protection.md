# Encryption and Data Protection Standard

## Data at rest
Customer data at rest is encrypted with AES-256. Databases, object storage and backups use AWS KMS customer managed keys. Keys are rotated every year, and key usage is logged in AWS CloudTrail.

## Data in transit
All external traffic uses TLS 1.2 or higher; TLS 1.0 and 1.1 are disabled. HSTS is enabled on every public endpoint. Traffic between internal services inside the VPC is also encrypted with TLS.

## Secrets
Application secrets are stored in AWS Secrets Manager and are never committed to source code. Secret scanning runs on every pull request.

## Hosting and data location
The platform runs on AWS. Customers in North America are hosted in the us-east-1 region and customers in the European Union are hosted in the eu-west-1 region. Customer data stays in the region chosen at signup; it is not replicated to another region.

## Environments
Production, staging and development run in separate AWS accounts. Production customer data is never copied into staging or development; those environments use generated test data.

## Customer data and AI
Northwind Ledger uses machine learning to read invoices. Customer data is not used to train models shared with other customers, and no customer data is sent to third-party model providers for training.

## Endpoint protection
Company laptops have full disk encryption, are managed through Kandji MDM, and run CrowdStrike Falcon endpoint detection and response. Screens lock after 5 minutes of inactivity.
