import * as Haptics from 'expo-haptics';
import type { MoveFeedback } from './engine/rules';

const safe = (p: Promise<void>) => p.catch(() => {});

/** Feedback aptico per ogni tipo di mossa. */
export function hapticFor(feedback: MoveFeedback) {
  switch (feedback) {
    case 'placed':
    case 'note':
      return safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    case 'mistake':
      return safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
    case 'unit':
      return safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    case 'won':
      return safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    default:
      return Promise.resolve();
  }
}

export const hapticSelect = () => safe(Haptics.selectionAsync());
