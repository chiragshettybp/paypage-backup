import {
  Baby,
  Ban,
  Bot,
  EyeOff,
  Flag,
  KeyRound,
  Landmark,
  MessageCircle,
  Pill,
  ShieldAlert,
  Siren,
} from 'lucide-react'
import { APP_NAME } from '../../../lib/constants'
import {
  BulletList,
  Callout,
  FaqList,
  FeatureGrid,
  LegalShell,
  LinkCardGrid,
  NumberedList,
  P,
  Section,
  SubSection,
  TermTable,
  type TocItem,
} from '../components'

const toc: TocItem[] = [
  { id: 'purpose-and-scope', label: 'Purpose and scope' },
  { id: 'prohibited-content', label: 'Prohibited content and goods' },
  { id: 'ip-infringement', label: 'IP infringement and counterfeits' },
  { id: 'fraud-and-deception', label: 'Fraud and misleading listings' },
  { id: 'payment-practices', label: 'Prohibited payment practices' },
  { id: 'spam-and-messaging', label: 'Spam and unsolicited contact' },
  { id: 'automation-and-scraping', label: 'Automation and scraping' },
  { id: 'unauthorised-access', label: 'Unauthorised access' },
  { id: 'adult-and-age-restricted', label: 'Adult and age-restricted' },
  { id: 'regulated-goods', label: 'Regulated goods' },
  { id: 'malicious-content', label: 'Malicious content' },
  { id: 'creator-data-duty', label: 'Data protection duties' },
  { id: 'enforcement', label: 'Enforcement' },
  { id: 'appeals', label: 'Appeals and reinstatement' },
  { id: 'reporting-abuse', label: 'Reporting abuse' },
  { id: 'policy-changes', label: 'Changes' },
]

export function AcceptableUsePage() {
  return (
    <LegalShell
      eyebrow="Policy"
      title="Acceptable Use Policy"
      description={
        <>
          This is the list of what cannot be sold or done on {APP_NAME}. It is deliberately concrete.
          Every row below has a stated reason and a stated consequence, so you can tell whether a rule
          affects you before you publish.
        </>
      }
      updated="3 October 2026"
      toc={toc}
      prev={{ title: 'Refund Policy', description: 'When money comes back', to: '/refund' }}
      next={{
        title: 'Merchant Agreement',
        description: 'The contract behind a seller account',
        to: '/merchant-agreement',
      }}
    >
      <div className="space-y-12">
        <Section
          id="purpose-and-scope"
          eyebrow="01"
          title="Purpose and scope"
          description="This policy applies to everyone on the platform: creators, buyers, and anyone using a PayPage storefront or link."
        >
          <P>
            {APP_NAME} exists so that independent creators can sell digital products and paid
            one-to-one sessions safely, with payments handled by a regulated processor. Anything that
            undermines that — illegality, deception, theft, or harm to another person — is out of
            bounds regardless of how popular it is.
          </P>
          <BulletList
            items={[
              'This policy is binding. Breaking it is a breach of the Terms & Conditions.',
              'The Acceptable Use Policy applies from the moment you sign up, including before you have published anything.',
              'We enforce this policy against listings and accounts. We do not need a buyer complaint to act on a rule breach.',
              'Where Indian law requires something different from this policy, the law wins.',
            ]}
          />
          <Callout tone="note" title="What we mean by a listing">
            A listing is anything you publish: a product, a session slot, a pay-what-you-want page,
            your storefront copy and images, your bio, and your AutoDM request details. All of it is in
            scope.
          </Callout>
        </Section>

        <Section
          id="prohibited-content"
          eyebrow="02"
          title="Prohibited content and goods"
          description="These categories cannot be sold here at all. Not at a lower price, not to a restricted audience, not temporarily."
        >
          <TermTable
            caption="Prohibited categories"
            head={['Category', 'Why it is banned', 'Consequence']}
            rows={[
              [
                'Illegal goods or services',
                'Selling them is a criminal offence under Indian law and exposes buyers to seizure and prosecution',
                'Immediate termination; balances frozen pending review',
              ],
              [
                'Content that is not yours',
                'Uploading material you did not create or license infringes someone else’s copyright',
                'Listing removed; repeat infringement terminates the account',
              ],
              [
                'Counterfeit or replica branded goods',
                'Trademark infringement and customs action; buyers are harmed financially',
                'Immediate termination and forfeiture of disputed funds',
              ],
              [
                'Stolen or fraudulently obtained property',
                'Handles, credentials, gift cards, SIM cards and payment instruments',
                'Immediate termination, referral to authorities',
              ],
              [
                'Hate speech or content inciting hatred',
                'Barred by the Code of Criminal Procedure 1973 read with the IT Act',
                'Immediate suspension, then termination',
              ],
              [
                'Content that promotes or glorifies violence',
                'Provokes harm and is illegal to host in India',
                'Immediate termination',
              ],
              [
                'Graphic sexual or exploitative material',
                'Non-consensual and exploitative content is prohibited outright',
                'Immediate termination and preservation of records',
              ],
              [
                'Deepfakes and impersonation',
                'Non-consensual likeness or fabricated statements attributed to a real person',
                'Listing removed; repeat infringement terminates',
              ],
              [
                'Personal data of other people',
                'Selling contact lists, phone numbers, ID scans or scraped profiles breaches privacy law',
                'Immediate termination',
              ],
              [
                'Malware, exploits and security bypass tools',
                'A creator storefront is not an acceptable distribution channel for attack tools',
                'Immediate termination',
              ],
              [
                'Misleading or non-existent products',
                'A listing for something you cannot deliver is fraud, not a refund issue',
                'Full reversal of earnings; account termination on pattern',
              ],
              [
                'Content that targets a person with harassment or abuse',
                'Harassment is unlawful and is a safety risk to real people',
                'Listing removed; sustained conduct terminates',
              ],
              [
                'Unlawful surveillance or tracking tools',
                'Covert monitoring of a person’s device or location is illegal',
                'Immediate termination',
              ],
              [
                'Auction and bidding schemes promising returns',
                'Public money solicitation schemes are banned under the Prize Chits and Money Circulation Schemes Act 1978',
                'Immediate termination',
              ],
            ]}
          />
        </Section>

        <Section
          id="ip-infringement"
          eyebrow="03"
          title="Intellectual property infringement and counterfeit goods"
          description="If a work belongs to someone else, you must be able to point to a licence that permits you to sell it."
        >
          <SubSection title="Where creators usually get this wrong">
            <BulletList
              items={[
                'Repackaging a course, e-book or preset from another platform and listing it as your own.',
                'Using a name, likeness or testimonial from the author of the material without written consent.',
                'Selling fonts, music, sample packs or stock footage outside their licence terms.',
                'Listing a trademark or brand name in a way that suggests official endorsement.',
                'Reselling a buyer’s purchased material to third parties through your storefront.',
              ]}
            />
          </SubSection>
          <SubSection title="How a claim is handled">
            <BulletList
              items={[
                'A valid notice goes to paypageapp@yahoo.com with the listing URL, identification of the work, a statement of authority, and a perjury statement.',
                'We remove or restrict the listing and notify you, usually the same business day.',
                'If you dispute it, you may file counter-notice with the same level of detail. We reassess.',
                'Two substantiated infringements from the same account leads to termination of the account, not just the listing.',
              ]}
            />
          </SubSection>
          <Callout tone="warning" title="Counterfeit goods are treated as fraud">
            Selling replicas is not a copyright dispute to be mediated. It ends the account and can
            end the funds, and we preserve the records.
          </Callout>
        </Section>

        <Section
          id="fraud-and-deception"
          eyebrow="04"
          title="Fraud, deception and misleading listings"
          description="A listing is a promise. If the promise is not true, the listing comes down."
        >
          <SubSection title="Prohibited">
            <BulletList
              items={[
                'Describing a product as original, exclusive or hand-made when it is not.',
                'Showing sample content, screenshots or results that do not come from the product sold.',
                'Claiming income, certification, qualifications or client lists you cannot evidence.',
                'Fabricating testimonials or buyer feedback.',
                'Using a countdown timer, fake scarcity or a false “selling fast” notice to pressure a purchase.',
                'Setting a price that excludes mandatory fees the buyer is not told about at checkout.',
                'Failing to deliver after payment, or delivering something materially different from the listing.',
              ]}
            />
          </SubSection>
          <SubSection title="How we decide">
            <P>
              We weigh buyer reports against the listing as it stood, the creator’s response, and the
              order history. Two credible reports on the same listing is enough for a review; a pattern
              of unresolved reports is enough for a suspension.
            </P>
          </SubSection>
        </Section>

        <Section
          id="payment-practices"
          eyebrow="05"
          title="Prohibited payment practices"
          description="The payment system is the part we are strictest about, because breaking it puts buyers and their money at risk."
        >
          <TermTable
            head={['Practice', 'Why it is banned']}
            rows={[
              [
                'Diverting a buyer off-platform after they found your listing here',
                'Removes buyer protection and the fee, and is the most common form of abuse we see',
              ],
              [
                'Taking payment by UPI, bank transfer or cash and refusing the PayPage order',
                'No escrow, no delivery record, no dispute route for the buyer',
              ],
              [
                'Processing a payment as a friend or family transfer to avoid fees',
                'Circumvents the processor’s controls and is reported to us by the processor',
              ],
              [
                'Creating a second account to reset limits or continue after a suspension',
                'Evasion of enforcement',
              ],
              [
                'Using PayPage to receive money on behalf of an undisclosed third party',
                'Money laundering and a breach of processor terms',
              ],
              [
                'Buying fake reviews, likes or testimonials',
                'A specific, provable deception, and buyers use reviews to decide',
              ],
              [
                'Encouraging or filing chargebacks to avoid a refund obligation',
                'Chargeback abuse; the account’s dispute ratio is tracked and a pattern ends the account',
              ],
              [
                'Coordinating transactions to inflate apparent sales volume',
                'Manipulates the metric buyers and our review process rely on',
              ],
            ]}
          />
          <Callout tone="warning" title="Ask before you route around checkout">
            If your listing needs a phone call, a form, or a deposit before the sale, describe that
            inside the listing and take the payment through PayPage. If the workflow genuinely cannot
            work on the platform, write to paypageapp@yahoo.com before you publish rather than after
            a buyer complains.
          </Callout>
        </Section>

        <Section
          id="spam-and-messaging"
          eyebrow="06"
          title="Spam, bulk messaging and unsolicited contact"
          description="AutoDM is a separate product with an approval step. Using it without approval, or to contact people who did not ask, is a termination offence."
        >
          <SubSection title="How AutoDM access works">
            <NumberedList
              items={[
                <>You request access from the AutoDM page in your dashboard and give the Instagram username you will run it from, plus an optional note of up to 500 characters explaining what you plan to automate.</>,
                'A member of the team reviews the request by hand. There is no instant approval.',
                'On approval, you get a link that opens the AutoDM product in a new tab. PayPage never embeds, proxies or reimplements it.',
                'A rejected request comes back with a written reason. You can submit a new request once you have fixed it; earlier attempts stay on the record.',
              ]}
            />
          </SubSection>
          <SubSection title="The rules that apply to any outreach, automated or manual">
            <BulletList
              items={[
                'Message only people who have asked to hear from you, or who have a genuine existing relationship with you. A purchased product is consent to be supported, not consent to a marketing campaign.',
                'Include a working opt-out in every message, and honour it immediately when someone asks to stop. Continuing after an opt-out is a termination offence.',
                'No bought, scraped or rented contact lists. Ever.',
                'Do not impersonate {APP_NAME}, or claim to be PayPage support collecting money or credentials.',
                'No threatening, humiliating or demeaning content directed at a recipient.',
                'No bulk cold messaging with the same text to many people — that is spam by definition.',
              ]}
            />
          </SubSection>
          <Callout tone="info" title="Messaging buyers about their own order is fine">
            Answering a question about a purchase, rescheduling a session, or sending the delivery link
            for an order is the service working as intended. A creator should not need approval for
            that.
          </Callout>
        </Section>

        <Section
          id="automation-and-scraping"
          eyebrow="07"
          title="Prohibited automation and scraping"
          description="You may automate your own business. You may not automate against the platform or anyone else on it."
        >
          <BulletList
            items={[
              'No scraping storefronts, listings, buyer names, prices or reviews — by crawler, by browser automation, or by API call.',
              'No bulk account creation, credential stuffing, or automated signup flows.',
              'No automated posting of listings you have not reviewed, or bulk edits made without review.',
              'No automated checkout at scale, and no placing orders on a buyer’s behalf without their instruction.',
              'No bots that load pages faster than a human, or that degrade service for other users.',
              'No reverse engineering the site, the app bundle or the API for a purpose other than the documented integration.',
            ]}
          />
          <P>
            Approved integrations are welcome. If you have built something that needs API access,
            write to paypageapp@yahoo.com and describe it — we read every request and respond.
          </P>
        </Section>

        <Section
          id="unauthorised-access"
          eyebrow="08"
          title="Unauthorised access and security circumvention"
          description="Accessing anything on the platform other than your own account and the pages intended for visitors is out of bounds."
        >
          <BulletList
            items={[
              'Accessing another creator’s dashboard, orders, files or payouts.',
              'Using a shared, bought or borrowed account, or obtaining access to an account by deception.',
              'Probing, scanning or port-scanning the platform, or testing it against anything but a vulnerability report.',
              'Bypassing download limits, expiring links, price restrictions or any access control we put in place.',
              'Uploading a file that executes on download, or crafting a filename or file type designed to attack our systems or a buyer’s device.',
              'Using a buyer’s personal data to access any account or service belonging to them.',
            ]}
          />
          <Callout tone="note" title="Security researchers">
            If you have found a genuine vulnerability, tell us at paypageapp@yahoo.com and give us
            reasonable time to fix it before disclosure. Good-faith reports are welcomed and we will
            not act against you for making one.
          </Callout>
        </Section>

        <Section
          id="adult-and-age-restricted"
          eyebrow="09"
          title="Adult content and age-restricted goods"
          description="PayPage does not host adult or sexually explicit material."
        >
          <BulletList
            items={[
              'No sexually explicit imagery, video, audio or text, whether free or paid.',
              'No pornographic content, and no content presented primarily to arouse.',
              'No sexual content involving anyone who has not clearly and lawfully consented to its sale.',
              'No sellers of sexual services. Sessions on PayPage are coaching, teaching, consulting, portfolio review, or similar professional services.',
              'No nudity or adult-themed material marketed to or visible to minors, in any framing.',
            ]}
          />
          <Callout tone="warning" title="Sessions are professional services">
            A paid one-to-one session on {APP_NAME} is a professional service delivered to an adult
            buyer. Anything that turns a booking into sexual contact, or that involves a client in
            anything sexual, ends the account immediately and is not a dispute we will mediate.
          </Callout>
        </Section>

        <Section
          id="regulated-goods"
          eyebrow="10"
          title="Regulated goods"
          description="These categories are not permitted on PayPage. This is not a grey area and there is no approved application."
        >
          <TermTable
            head={['Category', 'Status and reason']}
            rows={[
              [
                'Alcohol and tobacco',
                'Not permitted. Sale is subject to state excise licensing and age verification that PayPage does not perform.',
              ],
              [
                'Pharmaceuticals, medicines and supplements',
                'Not permitted. Drug sale requires a licensed pharmacy and prescription handling under the Drugs and Cosmetics Act 1940.',
              ],
              [
                'Medical or health advisory services by an unlicensed person',
                'Not permitted. Only registered practitioners may offer clinical advice; general fitness coaching is fine.',
              ],
              [
                'Financial products, investment advice or deposit schemes',
                'Not permitted. These require SEBI registration, and public deposit schemes are prohibited outright.',
              ],
              [
                'Insurance, loans and credit products',
                'Not permitted. These require IRDAI or RBI authorisation.',
              ],
              [
                'Gambling, betting, lottery and prediction-market products',
                'Not permitted. Gaming and money-circulation bans apply across states in India.',
              ],
              [
                'Prepaid, stored-value or gift instruments',
                'Not permitted. These are payment instruments under RBI rules.',
              ],
              [
                'Live animals, wildlife products or ivory',
                'Not permitted. Protected species and the Wildlife Protection Act apply.',
              ],
              [
                'Weapons, ammunition and explosives',
                'Not permitted. Sale is heavily restricted under the Arms Act and related rules.',
              ],
              [
                'Real estate, timeshares and property investment',
                'Not permitted. Requires registration under the Real Estate (Regulation and Development) Act 2016.',
              ],
            ]}
          />
          <P>
            Selling counselling, therapy, coaching, mentoring, fitness, nutrition education and
            business advisory services is permitted. Selling a product that needs a licence is not.
            When in doubt, ask us before you publish.
          </P>
        </Section>

        <Section
          id="malicious-content"
          eyebrow="11"
          title="Infringing or malicious content and malware"
          description="A buyer downloads whatever you upload. That makes file safety your responsibility, not ours."
        >
          <BulletList
            items={[
              <>No executables, scripts, installers or archives designed to install software. Allowed types are listed when you upload and the limit is <span className="font-medium text-foreground">100 MB</span> per product file.</>,
              'No scripts that run on the buyer’s machine, including macro-enabled documents and files with embedded code.',
              'No exploit code, credential dumps, keyloggers, ransomware samples, botnet components or bypass tools for paid software.',
              'No deliberately corrupted files sent to trigger a buyer’s antivirus.',
              'No hidden or misleading file contents — an archive labelled “templates” that contains something else is a deceptive listing.',
              'No redirect or phishing links presented as a download, and no request for the buyer’s password, OTP or banking details.',
            ]}
          />
          <Callout tone="info" title="We scan what is uploaded">
            Uploaded files are scanned before they are made available. A clean scan is not a warranty —
            it is one layer. If you need a guarantee, tell buyers to run their own check before opening
            a file.
          </Callout>
        </Section>

        <Section
          id="creator-data-duty"
          eyebrow="12"
          title="Data protection obligations for creators"
          description="As a creator you are a controller of your own customer data. Our privacy policy covers what we hold; this section covers what you must not do."
        >
          <BulletList
            items={[
              'Use the buyer’s details only to deliver, support and refund the order they placed.',
              'Do not export buyer contacts into a mailing list and message them without their own consent.',
              'Do not resell or share buyer data with a sponsor, agency or another creator.',
              'Do not request unnecessary personal data in a message — an address is not needed to deliver a file.',
              'Do not ask a buyer to complete a KYC-style form that is not ours, or to send identity documents by message.',
              'If you collect any personal data outside PayPage for a sale, you are responsible for it under the Digital Personal Data Protection Act 2023, including publishing your own privacy notice.',
              'Tell us at paypageapp@yahoo.com within 48 hours if you discover a data incident involving a buyer of yours.',
            ]}
          />
        </Section>

        <Section
          id="enforcement"
          eyebrow="13"
          title="Enforcement"
          description="Enforcement is graduated. Most problems start with a conversation; some do not get one."
        >
          <TermTable
            caption="Enforcement ladder"
            head={['Step', 'What triggers it', 'Effect']}
            rows={[
              [
                'Warning',
                'First breach of a minor rule, or a single credible buyer report',
                'Written notice with the specific clause breached and what to fix',
              ],
              [
                'Listing removal',
                'A listing breaks a rule in section 02, 03, 04, 09 or 11',
                'Listing unpublished immediately; account stays live',
              ],
              [
                'Feature limitation',
                'Pattern of complaints, slow session delivery, or a failed verification',
                'AutoDM access revoked, payouts paused, search visibility reduced',
              ],
              [
                'Suspension',
                'Repeated breach, a valid legal or takedown notice, a chargeback pattern',
                'Account frozen pending review; disputed funds held',
              ],
              [
                'Termination',
                'Fraud, counterfeit goods, malware, harassment, sexual services, or repeat infringement',
                'Account closed, listing removed, balance frozen for 60 days pending investigation',
              ],
            ]}
          />
          <BulletList
            items={[
              'We act on information from buyers, from payment processors, from rights holders, and from our own review. You do not need to be reported by a competitor to be reviewed.',
              'Where safety or law requires immediate action, we suspend first and review afterwards.',
              'We do not charge a fee for enforcement, and we do not profit from it.',
              'Public naming of a creator by us is a last resort and requires a prior warning, except where the law requires disclosure.',
            ]}
          />
        </Section>

        <Section
          id="appeals"
          eyebrow="14"
          title="Appeals and reinstatement"
          description="Every enforcement action except termination can be appealed once, by a person who was not involved in the original decision."
        >
          <NumberedList
            items={[
              'Write to paypageapp@yahoo.com from your account email with the word “appeal” in the subject and the listing or order reference.',
              'Tell us what you think we got wrong and what evidence supports it. A listing you have fixed is the strongest possible appeal.',
              'We acknowledge within 2 business days and decide within 5 business days.',
              'A successful appeal reverses the action and, where payout access was limited, is restored in full.',
              'A termination can be appealed once, within 90 days, only on the basis of new information or a process error. A second appeal of the same outcome is not available.',
            ]}
          />
          <Callout tone="note" title="Reinstatement is not automatic">
            Where an account was terminated for fraud, counterfeit goods or a data breach, reinstatement
            requires a new application, fresh verification, and a demonstrated change in how the
            business is run. We will tell you what would need to be true.
          </Callout>
        </Section>

        <Section
          id="reporting-abuse"
          eyebrow="15"
          title="Reporting abuse"
          description="Reports go to a human inbox. Tell us what happened, and we will tell you what we can do."
        >
          <FeatureGrid
            items={[
              {
                title: 'Email',
                description:
                  'paypageapp@yahoo.com is the single address for every kind of report — listing, payment, harassment, infringement or a safety concern.',
                icon: Flag,
              },
              {
                title: 'Include references',
                description:
                  'The listing URL or order reference, what you expected, what happened, and when. Screenshots help but are not required.',
                icon: ShieldAlert,
              },
              {
                title: 'Urgent safety',
                description:
                  'If someone is in immediate danger, contact the police first and then tell us. We will preserve records on request.',
                icon: Siren,
              },
              {
                title: 'Confidentiality',
                description:
                  'We do not disclose the identity of a reporter to the creator being reported, except where a legal process requires it.',
                icon: EyeOff,
              },
            ]}
          />
          <FaqList
            items={[
              {
                question: 'Will the seller know who reported them?',
                answer:
                  'No. We do not share a reporter’s identity with the creator reported, unless a court or the police require it, in which case we will tell the reporter first where we are allowed to.',
              },
              {
                question: 'I bought something off-platform before I found PayPage. Can you still help?',
                answer:
                  'No. We only have visibility and authority over sales made on PayPage. We can tell you what the buyer is generally entitled to and point you at the right consumer forum, but we cannot reverse a payment we did not handle.',
              },
              {
                question: 'What if I report someone and nothing happens?',
                answer:
                  'Write back and tell us what outcome you expected. If we disagree with your report we will explain the reason, in writing, and you can escalate to the reviewer described in the appeal section.',
              },
              {
                question: 'Can I report anonymously?',
                answer:
                  'We cannot act on an anonymous report on its own, but you can tell us you wish to remain unnamed in any onward communication and we will honour that.',
              },
            ]}
          />
        </Section>

        <Section
          id="policy-changes"
          eyebrow="16"
          title="Changes to this policy"
          description="New rules apply prospectively. We do not retroactively penalise conduct that was permitted when you did it."
        >
          <BulletList
            items={[
              'Every change is dated at the top of this page, and the previous version is available on request.',
              'A change that widens what is prohibited is announced by email to every creator 30 days before it takes effect.',
              'A change that only clarifies existing practice applies from publication.',
              'If a change would put an existing listing out of bounds, we notify you directly and give you 30 days to bring it into line or unpublish it.',
              'Conduct that was permitted before a change is not retroactively enforced.',
            ]}
          />
        </Section>

        <Section title="Related reading">
          <LinkCardGrid
            items={[
              {
                title: 'Terms & Conditions',
                description: 'The agreement this policy is enforced under.',
                to: '/terms',
                icon: Ban,
              },
              {
                title: 'Merchant Agreement',
                description: 'Fees, settlement and the commercial contract.',
                to: '/merchant-agreement',
                icon: Landmark,
              },
              {
                title: 'Trust & Safety',
                description: 'How we vet creators and handle safety reports.',
                to: '/trust-safety',
                icon: ShieldAlert,
              },
              {
                title: 'Contact Us',
                description: 'The form version of the same inbox.',
                to: '/contact',
                icon: MessageCircle,
              },
              {
                title: 'Security & Compliance',
                description: 'What we scan and how we protect the platform.',
                to: '/security',
                icon: KeyRound,
              },
              {
                title: 'Refund Policy',
                description: 'What happens to the money when a listing fails.',
                to: '/refund',
                icon: Pill,
              },
            ]}
          />
        </Section>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Ban aria-hidden="true" className="size-3.5" />
            No exceptions for high sellers.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Baby aria-hidden="true" className="size-3.5" />
            No accounts for under-18s.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Bot aria-hidden="true" className="size-3.5" />
            AutoDM access is reviewed by hand.
          </span>
        </div>
      </div>
    </LegalShell>
  )
}