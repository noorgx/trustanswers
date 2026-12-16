# Access Control Policy

## Identity and single sign-on
All workforce access to company systems goes through Okta single sign-on. Shared accounts are not allowed, with the exception of documented break-glass accounts whose credentials are kept in a sealed vault and whose use pages the security team.

## Multi-factor authentication
Multi-factor authentication is required for every workforce account, including contractors. Access to production systems requires a phishing-resistant factor: a WebAuthn security key. SMS is not accepted as a second factor.

## Least privilege and production access
Access is granted by role and follows least privilege. Engineers have no standing access to production. Production access is requested just in time through Teleport, approved by a second engineer, limited to 4 hours, and every session is recorded.

## Access reviews
Managers review the access of their teams every quarter. Access to production and to customer data is reviewed every quarter by the Head of Security. Review evidence is kept for the SOC 2 audit.

## Joiners, movers and leavers
Access is provisioned from the HR system when a person joins. When a person changes role, access that the new role does not need is removed within 5 business days. When a person leaves, all access is revoked within 24 hours, and on the same day for involuntary terminations.

## Passwords
Where single sign-on is not possible, passwords must be at least 14 characters and are stored in the company password manager.

## Customer authentication
Customers sign in with email and password or a magic link. Multi-factor authentication with an authenticator app is available to all customers and can be enforced by an administrator for the whole account. SAML 2.0 and OpenID Connect single sign-on and SCIM user provisioning are available on the Business plan.
