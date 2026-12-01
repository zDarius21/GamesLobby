import { FriendsView } from '@/features/multiplayer/components/FriendsView';

/** Scheda "Amici" del menu in basso della lobby. */
export default function FriendsTab() {
  return <FriendsView title="Amici" edges={['top', 'left', 'right']} />;
}
