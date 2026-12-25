# Webhook

A webhook channel sends your finished post to an address you choose. Use it to reach places WePosted doesn't post to yet, through Zapier, Make, n8n or your own code.

## Connect one

1. In Zapier, Make or n8n, start a workflow with a "webhook" trigger and switch it on. Copy its address.
2. In WePosted, open **Channels → Connect channel → Webhook**. Paste the address and give it a name.
3. WePosted sends a test message straight away. If the address doesn't accept it, nothing is saved.

You can connect several. A post is written for the first one, and you can add a version for each of the others while editing.

## What is sent

A `POST` with a JSON body when a version's time comes:

```json
{
  "event": "post.published",
  "id": "2f1c6f0e-6f0b-4b1e-9d3e-0f8f6d3f9a11",
  "title": "Shorter onboarding",
  "text": "We cut our onboarding from nine steps to three.",
  "media": [{ "url": "https://…", "type": "image/png", "alt": "The new first step", "name": "step.png" }]
}
```

- `media` links work without signing in for 24 hours, so download the files instead of storing the links.
- The test message has `"event": "ping"`.
- Answer with any 2xx status within 30 seconds. If you answer with JSON that has a `url` starting with `https://`, WePosted shows it as the post's link.

## Check it came from WePosted

If you set a signing secret, each request carries:

| Header | Value |
|---|---|
| `x-weposted-timestamp` | When it was sent, in seconds |
| `x-weposted-signature` | `sha256=` and the HMAC-SHA256, in hex, of `timestamp + "." + body` with your secret |
| `x-weposted-delivery` | The same as `id` |

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function isFromWePosted(headers, rawBody, secret) {
  const at = headers["x-weposted-timestamp"];
  if (Math.abs(Date.now() / 1000 - Number(at)) > 300) return false; // older than 5 minutes
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(`${at}.${rawBody}`).digest("hex")}`);
  const given = Buffer.from(headers["x-weposted-signature"] ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
```

## When something goes wrong

A clear "try later" (429) is tried again. If your address doesn't answer, or answers with a 5xx, WePosted can't tell whether the message arrived, so it stops and asks you instead of sending it twice.
