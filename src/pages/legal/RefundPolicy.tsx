import LegalLayout, { Section, Bullets, CONTACT_EMAIL } from "./LegalLayout";

/**
 * REFUND AND CANCELLATION POLICY
 * ==============================
 * Matches how Pro is actually sold (api/_razorpay.js): a one-time pass for 30
 * or 365 days that never renews by itself. If that changes to an auto-renewing
 * subscription, the cancellation section must change with it.
 */
const mail = (
  <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary hover:underline">{CONTACT_EMAIL}</a>
);

const RefundPolicy = () => (
  <LegalLayout
    title="Refund and Cancellation Policy"
    intro="How refunds and cancellation work for StudyBudieai Pro. The free plan costs nothing and needs no payment details."
  >
    <Section title="No automatic renewal">
      <p>
        Pro is a one-time payment for a fixed period: 30 days or 365 days. We do
        not store your card or UPI details and we never charge you again
        automatically. There is nothing to cancel. When the period ends, your
        account goes back to the free plan and your study history stays.
      </p>
    </Section>
    <Section title="7-day refund">
      <p>
        If Pro is not right for you, write to us within 7 days of paying and we
        will refund the full amount. Pro access ends when the refund is issued.
      </p>
    </Section>
    <Section title="Payment problems">
      <Bullets
        items={[
          "If you were charged twice for the same purchase, we refund the extra payment whenever you tell us.",
          "If money left your account but Pro did not start, tell us and we will either activate Pro or refund you in full.",
        ]}
      />
    </Section>
    <Section title="How to ask">
      <p>
        Email {mail} from the address on your account, with the payment date and
        the Razorpay payment ID if you have it. Approved refunds go back to the
        original payment method through Razorpay, and banks usually take 5 to 7
        working days to show them.
      </p>
      <p>
        If you are under 18, your parent or guardian can write to us on your
        behalf.
      </p>
    </Section>
  </LegalLayout>
);

export default RefundPolicy;
