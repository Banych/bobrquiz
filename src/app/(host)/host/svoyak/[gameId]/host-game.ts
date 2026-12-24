import { notFound } from 'next/navigation';
import {
  IdSchema,
  SvoyakError,
  type Language,
} from '@application/dtos/svoyak.dto';
import { getServices } from '@application/services/factories';
import { getCurrentUserId } from '@infrastructure/auth/get-current-user';

/**
 * Someone else's game shows the same not-found page as a missing one. Returns
 * only what a page may pass on: the rest of a game holds the answers.
 */
export const requireHostGame = async (
  gameId: string
): Promise<{ tvLanguage: Language }> => {
  const userId = await getCurrentUserId();
  // The database would fail on an id that cannot exist
  if (!userId || !IdSchema.safeParse(gameId).success) notFound();
  try {
    const { state } = await getServices().svoyakService.assertOwner(
      gameId,
      userId
    );
    return { tvLanguage: state.tvLanguage };
  } catch (error) {
    if (error instanceof SvoyakError && error.code === 'notFound') notFound();
    throw error;
  }
};
