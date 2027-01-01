# Google Search Console and Google Analytics

WePosted can show a brand's own numbers from both: clicks, average position and visits, the searches a site nearly ranks for, and pages people see but don't open. The Writer agent uses those searches when it suggests what to write. Access is read only.

## Set it up

1. In the [Google Cloud console](https://console.cloud.google.com/apis/library), in the project your sign-in client is in, turn on three APIs: **Google Search Console API**, **Google Analytics Data API** and **Google Analytics Admin API**.
2. Under **Google Auth Platform > Data access**, add these scopes:
   - `https://www.googleapis.com/auth/webmasters.readonly`
   - `https://www.googleapis.com/auth/analytics.readonly`
3. Under **Clients**, open your web client and add the redirect address `{WEPOSTED_URL}/api/google/callback`.
4. Set `GOOGLE_DATA=true` and restart.

To keep it apart from signing in, make a second web client and put it in `GOOGLE_DATA_CLIENT_ID` and `GOOGLE_DATA_CLIENT_SECRET` instead of step 4.

Google counts `analytics.readonly` as sensitive. Until it has [verified your app](https://support.google.com/cloud/answer/7454865), it shows people who connect Analytics a warning and lets in 100 of them. That is why Search Console is connected on its own: it has no warning.

## Use it

Open the SEO agent and press **Connect Search Console**. For visits, open Analytics and press **Connect Analytics**. WePosted picks the site and property whose address matches the brand's website, and asks when none does. It reads the last 28 days with every SEO check, or when you press **Refresh**.

With Search Console connected, the SEO agent also lists pages that lost at least 30% of their clicks since the 28 days before, if they had ten or more. Once a week the Writer agent writes a new version of the one that lost most and puts it in the Agents Feed. Switch it off on the SEO agent's page. On a server that charges, this comes with Pro.

## Speed tests

The site audit in Analytics can also have Google open a home page on a phone and on a computer, and show how fast each was. It needs a key of its own, and nobody has to connect anything:

1. In the same project, turn on the **PageSpeed Insights API**.
2. Under **APIs & Services > Credentials**, create an API key. Restrict it to the PageSpeed Insights API.
3. Put it in `PAGESPEED_API_KEY` and restart.

Only the address of the home page is sent. Google limits how many tests a key can run in a day. Without a key the audit leaves this part out.
