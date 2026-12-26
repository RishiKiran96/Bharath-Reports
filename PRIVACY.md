# Privacy commitments

Bharath Reports is intended to be a subscription-funded family health-record
service. We commit to the following principles for the service and require
equivalent terms of our commercial software licensees.

- No sale or monetization of user data, including anonymized or aggregated data.
- No advertising-related sharing, third-party independent commercial use or
  AI model training with user data.
- Collect and retain only what is needed to provide the requested service,
  keep it secure, or satisfy legal obligations. Delete data when those
  requirements expire, including through documented backup expiry processes.
- Stored records are central to the service; original uploaded report images
  and PDFs are intended for transient extraction. External processors may be
  used only under appropriate purpose, confidentiality, retention, security
  and no-training terms.
- Publish data-handling source for independent inspection, privacy verification
  and responsible security research.

The active self-hosted implementation and its current data flows are described
in [the API contract](self-hosted/docs/self-hosting/API-CONTRACT.md) and
[security review](self-hosted/docs/self-hosting/SECURITY-REVIEW.md).
These commitments guide engineering and commercial licensing. The application
remains pre-launch and synthetic-data-only. Before processing real records,
publish a service-specific privacy notice with controller contact, data
categories and purposes, retention periods, processor arrangements, rights
and grievance process, and verify the deployment and applicable legal obligations.
