import { ConflictException, NotFoundException } from '@nestjs/common';
import { Constants } from '@utils/constants/constants';

export const accountNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that account.",
  });

export const weddingNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that wedding.",
  });

export const transactionNotFound = () =>
  new NotFoundException({
    code: 'NOT_FOUND',
    message: "We couldn't find that transaction.",
  });

export const cannotActOnSelf = () =>
  new ConflictException({
    code: 'CANNOT_ACT_ON_SELF',
    message: "You can't do that to your own account. Ask another admin.",
  });

export const targetIsAdmin = () =>
  new ConflictException({
    code: 'TARGET_IS_ADMIN',
    message: 'Remove their admin role first.',
  });

export const accountPurged = () =>
  new ConflictException({
    code: 'ACCOUNT_PURGED',
    message:
      "This account's details have been deleted, so it can't be changed.",
  });

/** The UUID format, for searches that may be an exact id. */
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const notAnAdmin = () =>
  new ConflictException({
    code: 'NOT_AN_ADMIN',
    message: `This account isn't an admin, so it has no ${Constants.APP_NAME} Admin password.`,
  });
