import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { loadEnv } from "vite"
import pages from "../src/publicPages.json" with { type: "json" }

const env = loadEnv("production", process.cwd())
const site = env.VITE_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || ""
const token = env.VITE_GOOGLE_SITE_VERIFICATION?.trim()
const email = env.VITE_PUBLIC_CONTACT_EMAIL?.trim()
if (site && (!site.startsWith("https://") || new URL(site).origin !== site))
  throw Error("VITE_PUBLIC_SITE_URL must be an HTTPS origin")
if (token && !/^[\w-]+$/.test(token)) throw Error("Invalid Google verification token")
if (email && !/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email)) throw Error("Invalid public email")
const template = readFileSync("dist/index.html","utf8")
const block = /<!-- MB-SEO-START -->[\s\S]*?<!-- MB-SEO-END -->/
if (!block.test(template)) throw Error("SEO template missing")
const noindex = '<meta name="robots" content="noindex">'
writeFileSync("dist/workspace.html", template.replace(block, "<title>Mana Business</title>"+noindex))
for (const [path,[label,description]] of Object.entries(pages)) {
  const dir = "dist"+path
  mkdirSync(dir,{recursive:true})
  const title = label+" | Mana Business"
  const graph = {
    "@context":"https://schema.org",
    "@graph":[
      {"@type":"Organization","@id":site+"/#organization",name:"Mana Business",
       foundingDate:"2026",address:{"@type":"PostalAddress",addressCountry:"IN"},
       email:email || undefined,url:site || undefined,founder:{"@id":site+"/founder#person"}},
      {"@type":"Person","@id":site+"/founder#person",name:"Shaik Moulali",
       jobTitle:"Founder and Software Developer",worksFor:{"@id":site+"/#organization"}}
    ]
  }
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    '<meta property="og:site_name" content="Mana Business">',
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    site ? `<link rel="canonical" href="${site+path}"><meta property="og:url" content="${site+path}">` : noindex,
    token ? `<meta name="google-site-verification" content="${token}">` : "",
    `<script type="application/ld+json">${JSON.stringify(graph)}</script>`
  ]
  writeFileSync(dir+"/index.html",template.replace(block,tags.join("\n")))
}
const links = site ? Object.keys(pages).map(path=>`<url><loc>${site+path}</loc></url>`).join("\n") : ""
writeFileSync("dist/sitemap.xml",`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${links}</urlset>`)
writeFileSync("dist/robots.txt", "User-agent: *\n"+(site ? "Disallow: /api/\nSitemap: "+site+"/sitemap.xml\n" : "Disallow: /\n"))
if (!site || !email) console.warn("Release pending verified website origin or public email")
