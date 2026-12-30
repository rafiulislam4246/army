// r3-avatar: the shared office character. One figure for the office and the board.
//   Figure.tsx    the three.js person and chair (People.tsx imports these)
//   pose.ts       pure: shirt by role, skin/hair by id, the card pose per live state
//   DeskScene.tsx the card's desk-and-laptop scene around the figure
//   snapshot.tsx  one shared offscreen renderer, each look drawn once to an image
//   DeskAvatar.tsx the card avatar staff-board imports
export { DeskAvatar, cardPoseFor, type DeskAvatarProps } from './DeskAvatar'
export { CARD_POSE, POSE_WORD, type AvatarRole, type CardPose } from './pose'
