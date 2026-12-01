import * as Haptics from 'expo-haptics';
import type { MoveFeedback } from './engine/rules';
import { playJumpscare, warmJumpscare } from './jumpscare';

const safe = (p: Promise<void>) => p.catch(() => {});

/** Feedback aptico per ogni tipo di mossa. */
export function hapticFor(feedback: MoveFeedback) {
  if (feedback !== 'won') warmJumpscare();
  switch (feedback) {
    case 'placed':
    case 'note':
      return safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    case 'mistake':
      return safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
    case 'unit':
      return safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    case 'won':
      playJumpscare();
      return safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    default:
      return Promise.resolve();
  }
}

export const hapticSelect = () => safe(Haptics.selectionAsync());
