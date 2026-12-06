type WikidataClaim = {
  mainsnak?: { datavalue?: { value?: unknown } };
};

function firstEntityId(claims: WikidataClaim[] | undefined): string | undefined {
  return claims
    ?.map((claim) => (claim.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id)
    .find((entityId): entityId is string => Boolean(entityId));
}

export function primaryBookOriginCountryId(claims: Record<string, WikidataClaim[]> | undefined): string | undefined {
  return firstEntityId(claims?.P495) ?? firstEntityId(claims?.P17);
}
