import { Prisma } from '@prisma/client';
import { AppError, notFound } from '../../utils/app-error.js';
import * as repo from './accounts.repository.js';
import type { CreateAccountInput, UpdateAccountInput } from './accounts.schemas.js';

export interface SerializedAccount {
  id: string;
  name: string;
  broker: string | null;
  currency: string;
  tradeCount: number;
  createdAt: string;
  updatedAt: string;
}

export function serializeAccount(a: repo.AccountWithCount): SerializedAccount {
  return {
    id: a.id,
    name: a.name,
    broker: a.broker,
    currency: a.currency,
    tradeCount: a._count.trades,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

export async function listAccounts(userId: string): Promise<SerializedAccount[]> {
  const rows = await repo.listUserAccounts(userId);
  return rows.map(serializeAccount);
}

export async function createAccount(
  userId: string,
  input: CreateAccountInput,
): Promise<SerializedAccount> {
  try {
    const created = await repo.createUserAccount(userId, {
      name: input.name,
      broker: input.broker ?? null,
      currency: input.currency,
    });
    return serializeAccount(created);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new AppError(409, 'ACCOUNT_NAME_TAKEN', 'You already have a trading account with this nickname');
    }
    throw e;
  }
}

export async function updateAccount(
  userId: string,
  existing: repo.AccountWithCount,
  input: UpdateAccountInput,
): Promise<SerializedAccount> {
  try {
    const updated = await repo.updateUserAccount(userId, existing.id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.broker !== undefined ? { broker: input.broker } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
    });
    if (!updated) throw notFound('Trading account');
    return serializeAccount(updated);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new AppError(409, 'ACCOUNT_NAME_TAKEN', 'You already have a trading account with this nickname');
    }
    throw e;
  }
}

export async function deleteAccount(
  userId: string,
  existing: repo.AccountWithCount,
): Promise<void> {
  if (existing._count.trades > 0) {
    throw new AppError(
      409,
      'ACCOUNT_HAS_TRADES',
      'Cannot delete an account that still has trades. Delete or reassign its trades first.',
    );
  }

  const totalAccounts = await repo.countUserAccounts(userId);
  if (totalAccounts <= 1) {
    throw new AppError(
      422,
      'CANNOT_DELETE_LAST_ACCOUNT',
      'You must keep at least one trading account.',
    );
  }

  try {
    const deleted = await repo.deleteUserAccount(userId, existing.id);
    if (!deleted) throw notFound('Trading account');
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
      throw new AppError(
        409,
        'ACCOUNT_HAS_TRADES',
        'Cannot delete an account that still has trades. Delete or reassign its trades first.',
      );
    }
    throw e;
  }
}
