export type MatchType = '단식' | '복식' | '혼합복식' | '랠리' | '기타';
export type LocationRegion = '국내' | '국외' | '직접입력';

export const TENNIS_PTS = ['0', '15', '30', '40', 'Ad'] as const;
export type TennisPoint = typeof TENNIS_PTS[number];

export type GameScore = { my: TennisPoint; opp: TennisPoint };
export type SetScore  = { my: number; opp: number; games: GameScore[] };

export type Match = {
  id: string;
  date: string;
  type: MatchType;
  location: string;
  duration: string;
  sets: SetScore[];
};
