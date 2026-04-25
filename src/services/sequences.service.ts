import { Prisma } from "@prisma/client";

export const generateSequence = async (
  tx: Prisma.TransactionClient,
  orgId: number,
  entityType: string,
  prefix: string,
  length = 6
) => {
  // const currentYear = new Date().getFullYear();

  const sequence = await tx.sequences.upsert({
    where: {
      org_id_entity_type: {
        org_id: orgId,
        entity_type: entityType
        // year: currentYear
      }
    },
    update: {
      last_number: { increment: 1 }
    },
    create: {
      org_id: orgId,
      entity_type: entityType,
      // year: currentYear,
      last_number: 1
    }
  });

  const paddedNumber = String(sequence.last_number).padStart(length, "0");

  // return `${prefix}-${currentYear}-${paddedNumber}`;
  return `${prefix}${paddedNumber}`;
};
