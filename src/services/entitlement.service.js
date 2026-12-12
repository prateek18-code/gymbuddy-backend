// Single place that decides what a user is allowed to do.
//
// Subscriptions are not live yet. To start requiring a subscription for chat,
// set REQUIRE_SUBSCRIPTION_FOR_CHAT=true in .env and set user.subscription.plan
// to "premium" (with an optional currentPeriodEnd) from your payment webhook.

export const canUseChat = (user) => {
  if (process.env.REQUIRE_SUBSCRIPTION_FOR_CHAT !== "true") return true;

  const subscription = user?.subscription;

  if (subscription?.plan !== "premium") return false;

  return !subscription.currentPeriodEnd || subscription.currentPeriodEnd > new Date();
};

export const getEntitlements = (user) => ({
  chat: canUseChat(user),
});
