# Security policy

Please report vulnerabilities privately using GitHub's **Report a vulnerability** button (Security tab) rather than a public issue. We aim to reply within 5 working days.

Areas we care most about:

- Access to another workspace's data
- Server-side request forgery: every address a person types in must go through `src/core/safe-fetch.ts`
- Social account tokens or API keys leaking through the API, logs or errors
- Publishing something the owner did not approve, including through prompt injection
- API keys doing more than their permissions allow
