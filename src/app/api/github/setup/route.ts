import { baseUrl } from "@/core/media";

/** Where GitHub sends people after they picked repositories for its App. Nothing on this address is trusted: the page asks GitHub again. */
export const GET = () => Response.redirect(`${baseUrl()}/agents/code?github=picked`, 303);
