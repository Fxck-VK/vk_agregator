"use client";

import { useDictionary, useLocale, useMessages } from "@/i18n/LocaleProvider";
import Link from "@/i18n/Link";
import { RichMessage } from "@/i18n/RichMessage";
import { useRouter } from "@/i18n/navigation";

import { useEffect, useRef, useState } from "react";

import { assetPaths } from "@/assets/asset-paths";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop/ModalBackdrop";
import { ModalCloseButton } from "@/components/ui/ModalCloseButton/ModalCloseButton";
import { ScrollArea } from "@/components/ui/ScrollArea/ScrollArea";

import { useSubscriptionCheckout } from "@/features/subscriptions/use-subscription-checkout";
import { useReleaseView } from "@/features/release/ReleaseViewProvider";
import { useOptionalWorkspaceAccount } from "@/features/account/WorkspaceAccount/WorkspaceAccount";
import { StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { PaymentStatus } from "@/features/payments/PaymentStatus";
import { subscriptionCopy } from "@/features/subscriptions/copy";
import { SubscriptionPlanCards } from "./SubscriptionPlanCards";
import { PromoCodeDialog } from "./PromoCodeDialog";
import styles from "./SubscriptionPlansDialog.module.css";

type SubscriptionPlansDialogProps = {
  onClose: () => void;
};

export function SubscriptionPlansDialog(props: SubscriptionPlansDialogProps) {
  const account = useOptionalWorkspaceAccount();
  return <SubscriptionPlansContent key={account?.profile.account_id ?? "guest"} {...props}/>;
}

function SubscriptionPlansContent({ onClose }: SubscriptionPlansDialogProps) {
  const { enabled } = useReleaseView();
  const msg = useMessages();
  const promoText = useDictionary().promotions;
  const router = useRouter();
  const checkout = useSubscriptionCheckout();
  const {account,state} = checkout;
  const t = subscriptionCopy[useLocale()];
  const liteVisible = !account || !state.pending && !state.failed && state.data?.trial_used === false;
  const teamFeatures = [
    [msg("subscriptionPlansDialog.customLimits"), msg("subscriptionPlansDialog.flexibleSettingsForYourNeeds"), "customLimits"],
    [msg("subscriptionPlansDialog.prioritySpeed"), msg("subscriptionPlansDialog.dedicatedCapacityWithoutQueues"), "prioritySpeed"],
    [msg("subscriptionPlansDialog.teamCollaboration"), msg("subscriptionPlansDialog.sharedWorkspacesAndAccessManagement"), "teamwork"],
    [msg("subscriptionPlansDialog.personalSupport"), msg("subscriptionPlansDialog.anAccountManagerAndFastSupport"), "personalSupport"],
  ] as const;

  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const promoButtonRef = useRef<HTMLButtonElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [promoOpen, setPromoOpen] = useState(false);

  useEffect(() => {
    if (checkout.error || checkout.paymentID) feedbackRef.current?.focus();
  }, [checkout.error, checkout.paymentID]);

  useEffect(() => {
    const previouslyFocusedElement = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    closeButtonRef.current?.focus();

    return () => {
      previouslyFocusedElement?.focus();
    };
  }, []);

  return (
    <>
      <ModalBackdrop closeOnBackdropClick={!promoOpen} closeOnEscape={!promoOpen} onClose={onClose} testId="subscription-plans-backdrop">
        {(requestClose) => <section
          aria-hidden={promoOpen || undefined}
          aria-labelledby="subscription-plans-title"
          aria-modal={!promoOpen}
          className={styles.dialog}
          inert={promoOpen}
          role="dialog"
        >
          <ScrollArea className={styles.scrollArea}>
            <header className={styles.dialogHeader}>
              <div>
                <h2 id="subscription-plans-title">{msg("subscriptionPlansDialog.unlockMoreWithASubscription")}</h2>
              </div>
              <ModalCloseButton
                aria-label={msg("subscriptionPlansDialog.closePlans")}
                className={styles.closeButtonPlacement}
                onClick={requestClose}
                ref={closeButtonRef}
              />
              <button aria-haspopup="dialog" aria-expanded={promoOpen} className={styles.promoButton} disabled={checkout.busy || checkout.paymentID !== null} onClick={() => setPromoOpen(true)} ref={promoButtonRef} type="button">{checkout.promotion.quote ? promoText.applied(checkout.promotion.quote.code, checkout.promotion.quote.percent) : msg("subscriptionPlansDialog.activatePromoCode")}</button>
            </header>

            <div className={styles.plansContent}>
              <SubscriptionPlanCards liteVisible={liteVisible} amountForPlan={checkout.displayAmount}
                busyPlanID={checkout.busyPlanID}
                disabledPlan={id => Boolean(account) && (!checkout.available(id) || checkout.busy || checkout.paymentID !== null)}
                onActivate={id => { if (!account) router.push("/login"); else void checkout.purchase(id); }}>
                {enabled("teams") ? <article className={`${styles.planCard} ${styles.teamPlan}`}>
                  <div className={styles.planSummary}>
                    <h3>{msg("subscriptionPlansDialog.teamPlan")}</h3>
                    <p className={styles.description}>{msg("subscriptionPlansDialog.aBusinessPlanWithCustomPricingFor")}</p>
                    <button className={styles.managerButton} type="button">{msg("subscriptionPlansDialog.contactSales")}</button>
                  </div>
                  <ul className={styles.teamFeatureList}>
                    {teamFeatures.map(([title, description, icon]) => (
                      <li key={title}>
                        <AssetIcon className={styles.featureIcon} iconName={icon} source={assetPaths.icons.plans[icon]} />
                        <span><strong>{title}</strong><small>{description}</small></span>
                      </li>
                    ))}
                  </ul>
                </article> : null}
              </SubscriptionPlanCards>

              <footer className={styles.dialogFooter}>
                <p><RichMessage id="subscriptionPlansDialog.byPurchasingASubscriptionYouAgreeTo" values={{
                  agreement: <Link href="/legal/user-agreement" target="_blank" rel="noopener noreferrer">{msg("subscriptionPlansDialog.userAgreement")}</Link>,
                  recurring: <Link className={styles.recurringLink} href="/legal/paid-access" target="_blank" rel="noopener noreferrer">{msg("subscriptionPlansDialog.recurringPayments")}</Link>,
                }} /></p>
                {account && state.pending ? <StateNotice inline kind="loading">{t.loading}</StateNotice> : null}
                {state.failed ? <StateNotice inline kind="error" action={{label:t.retry,onClick:state.retry}}>{t.error}</StateNotice> : null}
                {checkout.error || checkout.paymentID ? <div ref={feedbackRef} tabIndex={-1}>
                  {checkout.error ? <StateNotice inline kind="error">{checkout.error}</StateNotice> : null}
                  {checkout.paymentID ? <PaymentStatus paymentID={checkout.paymentID} onDone={checkout.resetPayment}/> : null}
                </div> : null}
                <button className={styles.detailsButton} onClick={() => { onClose(); router.push("/pricing"); }} type="button">{msg("subscriptionPlansDialog.learnMoreAboutPlans")}</button>
              </footer>
            </div>
          </ScrollArea>
        </section>}
      </ModalBackdrop>
      {promoOpen ? <PromoCodeDialog onClose={() => setPromoOpen(false)} returnFocusRef={promoButtonRef} /> : null}
    </>
  );
}
