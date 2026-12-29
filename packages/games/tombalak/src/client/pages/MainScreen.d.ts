import type { ComponentType } from 'react';
export interface MainScreenProps {
  hubRoomCode?: string;
  hubHostPin?: string;
  embeddedInHub?: boolean;
  onOpenRadio?: () => void;
  onOpenPhotos?: () => void;
  onOpenAwards?: () => void;
  onDuckAudio?: (active: boolean) => void;
}
const MainScreen: ComponentType<MainScreenProps>;
export default MainScreen;
