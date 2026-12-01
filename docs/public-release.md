# SCHOOL-007 — public MVP release candidate

Scope: SCHOOL-001 progress persistence + SCHOOL-002 free introductory lesson landing. Based directly on main, with both independent changes integrated and both original QA workflows retained. No analytics, owner dashboard, server, CRM or personal data in this release. The other PRs remain independent drafts; do not merge them as a chain without integrating this release and re-running CI.

Release gates:
- Pass School progress regression and Mobile landing QA on this exact HEAD.
- Confirm owner-approved public Telegram destination @Alexfox14 and actual free-lesson availability. Telegram navigation is mocked in browser tests; no message is sent.
- Human review and explicit merge authorization. GitHub Pages deploy verification, physical Android/iPhone video playback, Telegram app opening and navigation smoke check after publish.
- If necessary revert the release commit via a new PR; keep production site stable.

The backend release is separate; requires hosting, HTTPS, secrets, access controls, retention/privacy review, and integrated regression. Do not put database files, secrets or real student records in the public repository.
