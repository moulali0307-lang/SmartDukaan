import { Barcode, Boxes, ChartNoAxesCombined, ArrowUpRight } from "lucide-react"
import pages from "../publicPages.json"
import "./PublicSite.css"

const features = [
  [Barcode, "At the counter", "Scan a barcode, register an unfamiliar product and split a bill between cash, card and UPI."],
  [Boxes, "In the stockroom", "Receive purchases, check low stock and record whether a returned item can go back on the shelf."],
  [ChartNoAxesCombined, "At closing time", "Compare counted cash with the drawer balance. Review sales, profit and GST, then export a PDF or Excel report."]
] as const

const email = import.meta.env.VITE_PUBLIC_CONTACT_EMAIL?.trim()
export default function PublicSite({path}: {path: keyof typeof pages}) {
  const home = path === "/"
  return <div className="mb-site">
    <header>
      <a className="mb-word" href="/"><b>MB</b> Mana Business</a>
      <nav aria-label="Public pages">{["features","pricing","about","founder","contact"].map(key =>
        <a key={key} aria-current={path === "/"+key ? "page" : undefined} href={"/"+key}>{key}</a>)}</nav>
      <a href="/login">Log in</a>
    </header>
    <main>
      <section>
        <div>
          <small>INDIA &nbsp; / &nbsp; EST. 2026</small>
          <h1>{home ? <>From first scan<br/>to <em>closing time.</em></> : pages[path][0]}</h1>
          <p>{home && "Bill customers, follow stock and balance the till in one place. Built for the everyday work of running a shop."}
          {path === "/features" && "Follow a sale from the scanner to the day’s reports. Track customer credit and share invoices manually through WhatsApp."}
          {path === "/about" && <>Founded in India in 2026 by <a href="/founder">Shaik Moulali</a>, Mana Business connects the sales counter with inventory and accounts so shop owners can see how each sale changes stock and cash.</>}
          {path === "/founder" && "Shaik Moulali founded Mana Business in India in 2026. As its software developer, he brings billing, purchasing and daily reporting together for retail teams."}
          {path === "/contact" && <>{email ? <>Email <a href={"mailto:"+email}>{email}</a> with your enquiry. </> : "A public support address has yet to be confirmed. "}For plan details, see <a href="/pricing">pricing</a>. Keep passwords and payment codes private.</>}</p>
          <div className="mb-actions"><a href="/register">Create account <ArrowUpRight size={18}/></a><a href="/pricing">View pricing</a></div>
        </div>
        <aside aria-label="Illustrative receipt">
          <small>EXAMPLE RECEIPT</small>
          <h2>Counter 01</h2>
          <p>Tea · 2 × ₹120 <strong>₹240</strong></p><p>Milk · 1 × ₹60 <strong>₹60</strong></p>
          <h3>Total <strong>₹300</strong></h3>
          <p>Cash ₹100 <strong>UPI ₹200</strong></p>
          <div aria-hidden="true"/>
        </aside>
      </section>
      {(home || path === "/features") && <article>{features.map(([Icon,title,body]) =>
        <div key={title}><Icon aria-hidden="true"/><h2>{title}</h2><p>{body}</p></div>)}</article>}
    </main>
    <footer>© 2026 Mana Business · India</footer>
  </div>
}
