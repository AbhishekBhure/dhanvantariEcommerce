type GuestOrderLinker = {
  updateMany(args: {
    where: { userId: null; addressPhone: string };
    data: { userId: string };
  }): Promise<{ count: number }>;
};

export async function linkGuestOrdersToAccount(
  orders: GuestOrderLinker,
  userId: string,
  verifiedPhone: string,
): Promise<number> {
  const result = await orders.updateMany({
    where: { userId: null, addressPhone: verifiedPhone },
    data: { userId },
  });
  return result.count;
}
