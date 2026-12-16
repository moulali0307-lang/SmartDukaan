import { useState } from "react";
import { Store, X, Info } from "lucide-react";
import { BRANDING, BRAND_COPYRIGHT } from "../../config/branding";
import "./CompanyAbout.css";

export default function CompanyAbout() {
  const [open, setOpen] = useState(false);

  return (
    <div className="mb-company-about">
      <button
        type="button"
        className="mb-about-trigger"
        onClick={() => setOpen(true)}
      >
        <Info size={14} />
        About {BRANDING.productName}
      </button>

      {open && (
        <dialog
          className="mb-about-dialog"
          aria-labelledby="mb-about-title"
          ref={node => {
            if (node && !node.open) node.showModal();
          }}
          onCancel={() => setOpen(false)}
          onClose={() => setOpen(false)}
        >
          <button
            type="button"
            className="mb-about-close"
            aria-label="Close company information"
            onClick={() => setOpen(false)}
          >
            <X size={20} />
          </button>

          <div className="mb-about-logo">
            <Store size={34} />
          </div>

          <h2 id="mb-about-title">
            {BRANDING.brandFirst}{" "}
            <strong>{BRANDING.brandSecond}</strong>
          </h2>

          <p>{BRANDING.tagline}</p>

          <div className="mb-about-details">
            <span>Founder</span>
            <strong>{BRANDING.founder}</strong>

            <span>Chief Executive Officer</span>
            <strong>{BRANDING.ceo}</strong>

            <span>Developed by</span>
            <strong>{BRANDING.developer}</strong>

            <span>Established</span>
            <strong>{BRANDING.establishedYear}</strong>

            <span>Country</span>
            <strong>{BRANDING.country}</strong>

            {BRANDING.companyRegistered &&
              BRANDING.registeredCompanyName && (
                <>
                  <span>Registered company</span>
                  <strong>
                    {BRANDING.registeredCompanyName}
                  </strong>
                </>
              )}
          </div>

          <small>{BRAND_COPYRIGHT}</small>
        </dialog>
      )}
    </div>
  );
}