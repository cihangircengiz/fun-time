import type { ComponentType } from 'react';
export interface PlayerAppProps {
  hubRoomCode?: string;
  hubPlayerId?: string;
  hubPlayerName?: string;
  hubHostPin?: string;
  isRemoteHost?: boolean;
  embeddedInHub?: boolean;
}
const PlayerApp: ComponentType<PlayerAppProps>;
export default PlayerApp;
