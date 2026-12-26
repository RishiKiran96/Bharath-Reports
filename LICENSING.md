# Bharath Reports licensing

Bharath Reports uses an open-core model. The following grants apply to
project-owned rights in the listed files in releases under this policy.

| Scope | License |
| --- | --- |
| Privacy/security verification tools: `tests/architecture/**`, `self-hosted/tests/self-hosted/architecture.test.mjs`, `self-hosted/api/src/crypto.ts`, `self-hosted/lib/data/upload.ts`, `self-hosted/tests/self-hosted/upload.test.ts` | Apache-2.0 |
| Data collection and processing: `self-hosted/api/src/schemas.ts`, `self-hosted/api/src/ocr.ts`, `self-hosted/lib/api/client.ts`, `self-hosted/lib/data/care.ts`, `self-hosted/tests/self-hosted/api-client.test.ts` | AGPL-3.0-only, or separate commercial license |
| All other project-owned source, including report-generation functionality and currently published premium-related code | BR-SAL-1.0 |
| Future unpublished premium functionality | Proprietary, with data-handling implementation made available for audit |

Full texts: [Apache-2.0](LICENSES/Apache-2.0.txt),
[AGPL-3.0-only](LICENSES/AGPL-3.0-only.txt), [BR-SAL-1.0](LICENSE),
and [commercial licensing](LICENSES/COMMERCIAL.md).
The table takes precedence over the repository's default license for the
specified paths. Third-party copyrights and licenses take precedence for
their respective material. See [Third-Party Notices](THIRD_PARTY_NOTICES.md).

Apache and AGPL users may use the listed components commercially in compliance
with the applicable license. AGPL users modifying a covered program that
interacts remotely over a network must offer its corresponding source to
remote users under section 13. Distribution and combined works can trigger
additional obligations. The optional commercial license requires a signed
agreement and is available only for material for which Bharath Reports holds
sufficient rights. Privacy commitments in [PRIVACY.md](PRIVACY.md) apply to
our hosted service and negotiated agreements, and do not add conditions to
the public Apache/AGPL grants.

Open-source component releases should carry their corresponding source,
license text and applicable notices. Changes intended for use under the
commercial license require recorded acceptance of [CLA.md](CLA.md).
Bharath Reports uses its own original code under its retained rights;
third-party AGPL material must be reviewed before combining with proprietary
components.

## Existing releases

Previous releases under [Business Source License 1.1](LICENSES/BUSL-1.1-legacy.txt)
retain the rights and automatic conversion commitments already granted.
This policy applies prospectively; it does not revoke those rights.

## Open-source components and grant applications

The privacy verification tools and collection/processing libraries above
are the project's open-source components. They can be used and developed
independently under their respective licenses. The full application is
source-available. The OCR module can be reused with Node and pdf-parse, the schema module with Zod, and the typed client with the Fetch API. The independent upload and client tests run with Node 22.13+ from the self-hosted directory using `node --test tests/self-hosted/upload.test.ts tests/self-hosted/api-client.test.ts`. Grant applications should describe the specific open-source
components and proposed maintenance work accurately; funding decisions are
made by the grant provider.
