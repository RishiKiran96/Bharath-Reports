# Third-Party Notices

Bharath Reports (Project Blue Arrow) reuses and adapts source code from the
open-source projects listed below. Full acquisition details (repository, exact
commit pin, acquisition date, selected paths, reuse classification) are
recorded in [`docs/provenance/UPSTREAM-SOURCES.md`](https://github.com/RishiKiran96/Bharath-Reports/blob/main/docs/provenance/UPSTREAM-SOURCES.md);
per-file adaptation records live in [`docs/provenance/ADAPTATION-LOG.md`](https://github.com/RishiKiran96/Bharath-Reports/blob/main/docs/provenance/ADAPTATION-LOG.md).

Reproducible pinned clones live under the gitignored `.upstream/` directory and
are created by `scripts/fetch-upstreams.ps1` (Windows) / `scripts/fetch-upstreams.sh` (POSIX).
Upstream trees are study sources only and are never deployed.

## MediKeep

- Repository: https://github.com/afairgiant/MediKeep
- Commit: `0638d50ed718f602782b8b8c9ebc605f49450118`
- License: Apache-2.0
- Role: Primary PHR UI, forms, report entry, export, responsive patterns, pure
  utilities, and test patterns. Adapted for the Bharath Reports family
  health-record product on Next.js + Supabase.

```
Copyright (c) MediKeep contributors.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use these files except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

## Health Samurai PHR

- Repository: https://github.com/HealthSamurai/phr
- Commit: `b2f88ca31698f42f02af333175796ee13fb32e05`
- License: MIT
- Role: Family/patient chart, generic health CRUD, patient summary,
  questionnaire, and FHIR mapping reference. Adapted for the Bharath Reports
  family/person model.

```
Copyright (c) Health Samurai

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Medplum

- Repository: https://github.com/medplum/medplum
- Commit: `b29db2f4d8db88d6d1fb0678ef86a881d0fd1fb7`
- Package versions: `@medplum/fhirtypes@5.1.31` (and, only if `FHIR1` proves a
  named utility is needed and client-safe, `@medplum/core@5.1.31`)
- License: Apache-2.0
- Role: Maintained FHIR R4 TypeScript types and selected pure utilities;
  React display reference only (`DiagnosticReportDisplay`).

```
Copyright (c) Medplum

Licensed under the Apache License, Version 2.0 (the "License");
you may not use these files except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

## ABDM FHIR Bundle Examples (Nirmitee)

- Repository: https://github.com/Nirmitee-tech/abdm-fhir-bundle-examples
- Commit: `3bb42ccfe185db597361cdc8e1d5e7ad9b8c445e`
- License: MIT
- Role: Deferred synthetic ABDM/FHIR bundle fixtures only. Not part of V1
  runtime; no ABHA/ABDM connectivity claims.

```
Copyright (c) Nirmitee

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Other dependencies

The deployed application also uses published npm packages (Next.js, React,
Mantine, Supabase JS, i18next, Tabler icons, Medplum types). Their notices and
license terms apply as distributed with each package. Exact pins are locked in
`package-lock.json`.

The self-hosted web and API lockfiles also identify dependency licenses.
In particular, bundled Sharp/libvips platform packages include LGPL-3.0-or-later
material and caniuse-lite is CC-BY-4.0. Preserve the dependency license files
and satisfy applicable source/attribution obligations when distributing binaries.
The PDF parser, Fastify, PostgreSQL client and Zod use their respective
package licenses. Third-party dependencies are outside the project's
commercial relicensing grant.

## License of this project

Bharath Reports uses the open-core licensing policy described in [LICENSING.md](LICENSING.md). The upstream components incorporated into this project retain their original license terms and notices.
