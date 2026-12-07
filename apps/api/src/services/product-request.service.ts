import { prisma } from "../lib/prisma.js";

import type {
  CreateProductRequestInput,
  ProductRequestListInput
} from "../validators/product-request.validator.js";

import type { Prisma } from "../generated/prisma/index.js";

export class ProductRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "ProductRequestError";
  }
}

const requestSelect = {
  id: true,
  barcode: true,
  suggestedName: true,
  notes: true,
  status: true,
  rejectionReason: true,
  createdAt: true,
  updatedAt: true,
  reviewedAt: true,
  requestedBy: {
    select: {
      id: true,
      name: true,
      role: true
    }
  },
  reviewedBy: {
    select: {
      id: true,
      name: true
    }
  },
  product: {
    select: {
      id: true,
      name: true,
      barcode: true,
      sellingPrice: true,
      isActive: true
    }
  }
} satisfies Prisma.ProductRegistrationRequestSelect;

export async function createProductRequest(
  storeId: string,
  userId: string,
  input: CreateProductRequestInput
) {
  return prisma.$transaction(async (tx) => {

    const existingProduct = await tx.product.findFirst({
      where: {
        storeId,
        barcode: input.barcode
      },
      select: {
        id: true,
        isActive: true
      }
    });

    if (existingProduct) {
      throw new ProductRequestError(
        409,
        existingProduct.isActive
          ? "This barcode is already registered."
          : "This product is inactive. Contact the store owner."
      );
    }

    const existingRequest =
      await tx.productRegistrationRequest.findFirst({
        where: {
          storeId,
          barcode: input.barcode,
          status: "PENDING"
        },
        select: {
          id: true
        }
      });

    if (existingRequest) {
      throw new ProductRequestError(
        409,
        "A pending request already exists for this barcode."
      );
    }

    return tx.productRegistrationRequest.create({
      data: {
        storeId,
        requestedById: userId,
        barcode: input.barcode,
        suggestedName: input.suggestedName ?? null,
        notes: input.notes ?? null
      },
      select: requestSelect
    });

  }, {
    isolationLevel: "Serializable"
  });
}

export async function listProductRequests(
  storeId: string,
  input: ProductRequestListInput,
  requestedById?: string
) {
  const where: Prisma.ProductRegistrationRequestWhereInput = {
    storeId,

    ...(requestedById
      ? { requestedById }
      : {}),

    ...(input.status !== "ALL"
      ? { status: input.status }
      : {})
  };

  const [total, requests] = await prisma.$transaction([
    prisma.productRegistrationRequest.count({
      where
    }),

    prisma.productRegistrationRequest.findMany({
      where,
      select: requestSelect,
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" }
      ],
      skip: (input.page - 1) * input.limit,
      take: input.limit
    })
  ], {
    isolationLevel: "RepeatableRead"
  });

  return {
    requests,
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.max(
        1,
        Math.ceil(total / input.limit)
      )
    }
  };
}
