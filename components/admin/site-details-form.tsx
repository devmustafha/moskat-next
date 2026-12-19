import { ActionForm } from "@/components/admin/action-form";
import { updateSiteDetailsAction } from "@/app/admin/actions";
import { HOURS_SERVICES, hoursFieldName, SITE_LIMITS, type SiteDetailsInput } from "@/lib/site-details";

const hint = "font-normal text-ink-muted";
const label = "grid content-start gap-2 text-caption font-medium";

function Fieldset({ legend, description, children }: { legend: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-4 rounded-card border border-line p-5 md:p-6">
      <legend className="px-1 text-h4">{legend}</legend>
      {description && <p className="-mt-2 text-small text-ink-muted">{description}</p>}
      {children}
    </fieldset>
  );
}

/**
 * The hospital's public details, as admins edit them. Opening hours have a fixed number of rows
 * per service; blank rows are ignored, so no script is needed to add or remove them.
 */
export function SiteDetailsForm({ details }: { details: SiteDetailsInput }) {
  return (
    <ActionForm action={updateSiteDetailsAction} submitLabel="Save site details" className="gap-6">
      <Fieldset legend="Hospital" description="Shown in the header, footer, page titles and emails.">
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={label}>
            Name
            <input name="name" required maxLength={SITE_LIMITS.name} defaultValue={details.name} autoComplete="organization" className="field" />
          </label>
          <label className={label}>
            Tagline
            <input name="tagline" required maxLength={SITE_LIMITS.tagline} defaultValue={details.tagline} className="field" />
            <span className={hint}>Above the headline on the home page.</span>
          </label>
        </div>
        <label className={label}>
          Description
          <textarea name="description" rows={2} required maxLength={SITE_LIMITS.description} defaultValue={details.description} className="field" />
          <span className={hint}>One sentence, in the footer and for search engines.</span>
        </label>
      </Fieldset>

      <Fieldset legend="Phone and email">
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={label}>
            Main phone number
            <input name="phone" type="tel" required maxLength={SITE_LIMITS.phone} defaultValue={details.phone} className="field" />
            <span className={hint}>Appointments and general questions. Write it as patients should see it, e.g. +234 803 123 4567.</span>
          </label>
          <label className={label}>
            Email
            <input name="email" type="email" required maxLength={SITE_LIMITS.email} defaultValue={details.email} className="field" />
          </label>
          <label className={label}>
            24-hour emergency line
            <input name="emergencyPhone" type="tel" required maxLength={SITE_LIMITS.phone} defaultValue={details.emergencyPhone} className="field" />
            <span className={hint}>The hospital’s emergency department. Shown at the top of every page.</span>
          </label>
          <label className={label}>
            Public emergency number
            <input name="publicEmergencyPhone" type="tel" required maxLength={SITE_LIMITS.phone} defaultValue={details.publicEmergencyPhone} className="field" />
            <span className={hint}>The national number for ambulances, e.g. 112.</span>
          </label>
        </div>
      </Fieldset>

      <Fieldset legend="Address" description="The map and “Get directions” links are made from this address.">
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={label}>
            Address line 1
            <input name="addressLine1" required maxLength={SITE_LIMITS.addressLine} defaultValue={details.addressLine1} autoComplete="address-line1" className="field" />
          </label>
          <label className={label}>
            <span>
              Address line 2 <span className={hint}>(optional)</span>
            </span>
            <input name="addressLine2" maxLength={SITE_LIMITS.addressLine} defaultValue={details.addressLine2} autoComplete="address-level2" className="field" />
            <span className={hint}>e.g. city and state.</span>
          </label>
        </div>
      </Fieldset>

      <Fieldset
        legend="Opening hours"
        description={`Up to ${SITE_LIMITS.hoursRows} rows for each service, e.g. “Monday – Friday” and “8:00 am – 6:00 pm”. Leave rows you don’t need empty.`}
      >
        <div className="grid gap-6 lg:grid-cols-3">
          {HOURS_SERVICES.map(({ key, service }) => (
            <div key={key} role="group" aria-labelledby={`hours-${key}`} className="grid content-start gap-2">
              <h3 id={`hours-${key}`} className="text-small font-medium">
                {service}
              </h3>
              <div className="grid grid-cols-2 gap-2 text-caption text-ink-muted" aria-hidden="true">
                <span>Days</span>
                <span>Hours</span>
              </div>
              {Array.from({ length: SITE_LIMITS.hoursRows }, (_, row) => {
                const value = details.hours[key][row];
                return (
                  <div key={row} className="grid grid-cols-2 gap-2">
                    <input
                      name={hoursFieldName(key, row, "days")}
                      aria-label={`${service}, row ${row + 1}: days`}
                      maxLength={SITE_LIMITS.hoursText}
                      defaultValue={value?.days}
                      className="field"
                    />
                    <input
                      name={hoursFieldName(key, row, "hours")}
                      aria-label={`${service}, row ${row + 1}: hours`}
                      maxLength={SITE_LIMITS.hoursText}
                      defaultValue={value?.hours}
                      className="field"
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </Fieldset>

      <Fieldset legend="Getting here" description="On the contact page, next to the map. Leave a box empty to leave it out; with all three empty, the section is hidden.">
        <div className="grid gap-5 sm:grid-cols-3">
          <label className={label}>
            By car
            <textarea name="travelByCar" rows={4} maxLength={SITE_LIMITS.travel} defaultValue={details.travelByCar} className="field" />
          </label>
          <label className={label}>
            By bus
            <textarea name="travelByBus" rows={4} maxLength={SITE_LIMITS.travel} defaultValue={details.travelByBus} className="field" />
          </label>
          <label className={label}>
            Accessibility
            <textarea name="accessibility" rows={4} maxLength={SITE_LIMITS.travel} defaultValue={details.accessibility} className="field" />
          </label>
        </div>
      </Fieldset>
    </ActionForm>
  );
}
