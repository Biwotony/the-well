import { type Navigate, RouteLink } from "./navigation";
import { privacyEmail, editorialEmail } from "./content";

export function ReaderAbout({ onNavigate }: { onNavigate: Navigate }) {
  return <main className="web-page web-container reader-info reader-about">
    <div className="web-page-intro"><p className="kicker">About Our Honest Days</p><h1>Room for an honest conversation.</h1></div>
    <p>Perhaps you’ve lain awake beside someone you love, wondering how to begin a conversation you’ve already had a hundred times in your head. Perhaps you still reach for the phone to call someone you miss.</p>
    <p>We write for people living through the quiet, complicated seasons of ordinary life. At <em>Our Honest Days</em>, you’ll find original, character-driven fiction and grounded Christian reflections on marriage, grief, caregiving, church life and starting again.</p>
    <p>We hope you’ll recognise a little of your own life in these stories, feel less alone and find words for the conversations that matter to you.</p>
    <h2>How we work</h2>
    <p>You can read our <RouteLink to={{ screen: "stories" }} navigate={onNavigate}>stories</RouteLink> for free. Our <RouteLink to={{ screen: "journey" }} navigate={onNavigate}>guided reflections</RouteLink> give you questions to sit with on your own or explore with a small group.</p>
    <p>If you’d like to use a story with your church, write to us about printed discussion guides and church licences.</p>
    <h2>Privacy &amp; care</h2>
    <p>We don’t sell your data or save your private reflection answers. <RouteLink to={{ screen: "privacy" }} navigate={onNavigate}>Read our Privacy &amp; Analytics Policy</RouteLink>.</p>
    <p><em>This site offers reflection and education. It cannot provide personal counselling, medical advice, or an emergency response.</em></p>
    <h2>Stay in touch</h2>
    <p><a href={"mailto:" + editorialEmail + "?subject=Join%20the%20free%20story%20list&body=Please%20add%20me%20to%20the%20free%20Our%20Honest%20Days%20email%20list%20for%20new%20stories."}>Join our free email list</a> to hear when we publish a new story. Send the prepared email to request a place on the list. You can also <a href="/feed.xml">follow via RSS</a>.</p>
    <p>For corrections, church enquiries or a note about a story, write to <a href={"mailto:" + editorialEmail}>{editorialEmail}</a>. For corrections, please include the page link and leave out private details about yourself or others.</p>

  </main>;
}

export function ReaderPrivacy() {
  return <main className="web-page web-container reader-info">
    <div className="web-page-intro"><p className="kicker">Our Honest Days</p><h1>Privacy &amp; Analytics Policy</h1></div>
    <h2>Reading and privacy</h2>
    <p>You can preview stories without an account. To unlock a full story when prompted, enter the code we send to your email. We save your address, confirmation status, the story you joined from and your weekly email preference. Signing in doesn’t subscribe you. Search text stays on this page. Reflection choices clear when you leave a story and practice progress resets when you reload. We don’t save private answers to a database or sell your data.</p>
    <p>Our website host and Supabase receive technical requests to deliver pages and stories. These may include your IP address and the requested page. If you sign in, Supabase manages your email address and session.</p>
    <h2>Optional analytics</h2>
    <p>If you allow Google Analytics 4, Google receives device and network information to measure reading progress, journey starts and voluntary completions, sharing and visits from our campaigns. Analytics cookies last up to 30 days from your latest visit. We exclude search text, story titles, private answers and contact details.</p>
    <p>Analytics stays off unless you opt in. Where available, you can change your choice at the bottom of the page. We remember your preference in this browser.</p>
    <h2>Email and subscriptions</h2>
    <p>When you email us, we receive your address and message. We only add you to the story list if you ask to join. You can reply to an update or write to hello@ourhonestdays.com to unsubscribe. If you follow via RSS, your feed reader manages that subscription.</p>
    <h2>Privacy requests</h2>
    <p>Email <a href={"mailto:" + privacyEmail}>{privacyEmail}</a> to ask about your information or request a correction or deletion.</p>
  </main>;
}
