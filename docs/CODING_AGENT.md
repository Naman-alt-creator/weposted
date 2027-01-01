# The Coding agent

It reads the code of a brand's own website on GitHub, fixes up to five things the SEO and GEO agents found, and opens one pull request. It never merges: the website changes when a person merges the pull request.

## Connect a repository

**With a key.** Works on every server, with nothing to set up. On the Coding agent's page, press **Make one on GitHub**. Under "Repository access", choose only the repository your website is made from, generate the key and paste it. It needs **Contents** and **Pull requests**, both read and write, and nothing else. GitHub ends the key after 90 days, and then you connect again.

**With one button.** Your server needs a GitHub App of its own. This command fills it in for you:

```bash
npm run github:setup -- https://your-address
```

Open the page it names, continue on GitHub and press **Create GitHub App**. The keys go to `.env`, or to the linked Vercel project if you add `--vercel`. They are never shown. Restart or deploy, and people see **Connect GitHub**.

To make the App by hand, use these settings:

| Setting | Value |
|---|---|
| Callback URL | `{WEPOSTED_URL}/api/github/callback` |
| Setup URL, with "Redirect on update" on | `{WEPOSTED_URL}/api/github/setup` |
| Webhook | Off |
| Repository permissions | Contents: read and write. Pull requests: read and write |

Then fill in `GITHUB_APP_ID`, `GITHUB_APP_SLUG` (the name in the App's address), `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` and `GITHUB_APP_PRIVATE_KEY`. The private key goes on one line, with `\n` for each new line.

## What it does with the code

1. It lists the repository's file names. The AI picks up to ten files that matter for the chosen fixes, and only those are opened.
2. The AI proposes small replacements. Each one must match exactly one place in the file. Changes that upset the brackets or the JSON, add a script, or add a link to another site are dropped.
3. It makes a new branch called `weposted/site-fixes-…` with one commit, and opens a pull request that gives a reason for every change and lists what it left alone.

It never opens or changes `.env` files, workflows, packages and lock files, build settings, middleware, API routes or tests. It doesn't run your code, so let your own tests and preview check the pull request.

Once a repository is connected it looks for something to fix every day, and you can change that on its page. It works on one pull request at a time. If you close one without merging, it doesn't propose the same fixes again by itself.

## Posts from your releases

Once GitHub is connected, every release you publish there becomes one draft in the Agents Feed. WePosted looks about once an hour. Drafts and pre-releases on GitHub don't count, and neither do lines nobody outside the team reads, such as version bumps and "Full Changelog". If that leaves nothing, it says so and writes nothing. On the same page you can pick another of the repositories you allowed, or switch it off. On a server that charges, this comes with Pro.

## Without GitHub

Pick the fixes and press **Use my own coding tool**. You get one text to paste into any coding assistant or send to a developer. It uses no AI.
