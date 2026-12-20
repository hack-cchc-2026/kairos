# Run the repository checks on pull requests

Implements the automated checks in [0035](0035-production-on-railway.md) for pull requests and pushes to main. Use a disposable PostgreSQL 17 service and read-only repository access. Pin action versions to commits. Run type checking, ESLint, unit and PostgreSQL tests, then the production build. Live provider calls and Railway deploys stay outside CI. CRAP measurement remains a separate review check until the repository has a configured checker.
