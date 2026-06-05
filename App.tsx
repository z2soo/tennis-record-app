import { StatusBar } from 'expo-status-bar';
import { useState, useRef, useEffect } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity,
  FlatList, SafeAreaView, ScrollView, Modal, ActivityIndicator, Image,
  PanResponder, Animated,
} from 'react-native';

// ── API 키 설정 ────────────────────────────────────────
// 카카오 개발자 콘솔 (https://developers.kakao.com) → 내 애플리케이션 → REST API 키
const KAKAO_REST_KEY = process.env.EXPO_PUBLIC_KAKAO_REST_KEY ?? '';
// Google Cloud Console (https://console.cloud.google.com) → Places API 키
const GOOGLE_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_API_KEY ?? '';

// ── 장소 검색 타입 ─────────────────────────────────────
type PlaceResult = { name: string; address: string };
type LocationRegion = '국내' | '국외' | '직접입력' | '즐겨찾기';

// ── 타입 ──────────────────────────────────────────────
type MatchType = '단식' | '복식' | '혼합복식' | '랠리' | '기타';
const TENNIS_PTS = ['0', '15', '30', '40', 'Ad'] as const;
type TennisPoint = typeof TENNIS_PTS[number];

type SetPt = 0 | 15 | 30 | 40 | 'Game';
type SetScore = { my: SetPt; opp: SetPt; deuce: boolean };

type Match = {
  id: string;
  date: string;
  type: MatchType;
  location: string;
  duration: string;
  sets: SetScore[];
};

// ── 헬퍼 ─────────────────────────────────────────────
const MATCH_TYPES: MatchType[] = ['단식', '복식', '혼합복식', '랠리', '기타'];

const SET_PTS: SetPt[] = [0, 15, 30, 40, '승'];
function nextPt(v: SetPt): SetPt { const i = SET_PTS.indexOf(v); return SET_PTS[Math.min(i + 1, 4)]; }
function prevPt(v: SetPt): SetPt { const i = SET_PTS.indexOf(v); return SET_PTS[Math.max(i - 1, 0)]; }

function matchResult(sets: SetScore[]): '승' | '패' | '무승부' | '-' {
  if (!sets.length) return '-';
  const myS  = sets.filter(s => s.my  === '승').length;
  const oppS = sets.filter(s => s.opp === '승').length;
  if (myS > oppS) return '승';
  if (oppS > myS) return '패';
  if (myS === oppS && myS > 0) return '무승부';
  return '-';
}

function emptySet(): SetScore { return { my: 0, opp: 0, deuce: false }; }

// ── 장소 검색 모달 ────────────────────────────────────
function LocationPickerModal({
  visible, onSelect, onClose, favorites, onAddFavorite, onRemoveFavorite,
}: {
  visible: boolean;
  onSelect: (place: string) => void;
  onClose: () => void;
  favorites: string[];
  onAddFavorite: (place: string) => void;
  onRemoveFavorite: (place: string) => void;
}) {
  const [region, setRegion] = useState<LocationRegion>('국내');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [emptyHint, setEmptyHint] = useState(false);

  async function search() {
    if (!query.trim()) {
      setResults([]); setError(''); setEmptyHint(true); return;
    }
    setEmptyHint(false); setLoading(true); setError(''); setResults([]);
    try {
      if (region === '국내') {
        const res = await fetch(
          `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&size=10`,
          { headers: { Authorization: `KakaoAK ${KAKAO_REST_KEY}` } }
        );
        const json = await res.json();
        if (!res.ok) throw new Error(json.message || '카카오 검색 오류');
        setResults((json.documents ?? []).map((d: any) => ({
          name: d.place_name,
          address: d.road_address_name || d.address_name,
        })));
      } else {
        const res = await fetch(
          `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&key=${GOOGLE_API_KEY}`
        );
        const json = await res.json();
        if (json.status !== 'OK' && json.status !== 'ZERO_RESULTS')
          throw new Error(json.error_message || 'Google 검색 오류');
        setResults((json.results ?? []).map((r: any) => ({
          name: r.name,
          address: r.formatted_address,
        })));
      }
    } catch (e: any) {
      setError(e.message ?? '검색 중 오류가 발생했어요');
    }
    setLoading(false);
  }

  function handleClose() {
    setQuery(''); setResults([]); setError(''); setEmptyHint(false);
    onClose();
  }

  function selectAndClose(place: string) {
    onSelect(place); handleClose();
  }

  const TABS: { key: LocationRegion; icon: string; label: string }[] = [
    { key: '국내',    icon: '🇰🇷', label: '국내'    },
    { key: '국외',    icon: '🌐',   label: '국외'    },
    { key: '직접입력', icon: '✏️',  label: '직접입력' },
    { key: '즐겨찾기', icon: '⭐',  label: '즐겨찾기' },
  ];

  return (
    <Modal visible={visible} animationType="slide">
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
        <View style={lp.header}>
          <Text style={lp.title}>장소 검색</Text>
          <TouchableOpacity onPress={handleClose}>
            <Text style={lp.close}>닫기</Text>
          </TouchableOpacity>
        </View>

        {/* 탭 */}
        <View style={lp.toggle}>
          {TABS.map(({ key, icon, label }) => (
            <TouchableOpacity
              key={key}
              style={[lp.toggleBtn, region === key && lp.toggleActive]}
              onPress={() => { setRegion(key); setResults([]); setError(''); setEmptyHint(false); }}
            >
              <Text style={[lp.toggleTxt, region === key && lp.toggleTxtActive]}>
                {icon} {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* 즐겨찾기 탭 */}
        {region === '즐겨찾기' && (
          <FlatList
            data={favorites}
            keyExtractor={(_, i) => String(i)}
            contentContainerStyle={{ padding: 16 }}
            renderItem={({ item }) => (
              <View style={lp.favItem}>
                <TouchableOpacity style={{ flex: 1 }} onPress={() => selectAndClose(item)}>
                  <Text style={lp.favName}>⭐ {item}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onRemoveFavorite(item)} style={lp.favRemoveBtn}>
                  <Text style={lp.favRemoveTxt}>✕</Text>
                </TouchableOpacity>
              </View>
            )}
            ListEmptyComponent={
              <View style={lp.hintMsg}>
                <Text style={lp.hintTxt}>아직 즐겨찾기한 장소가 없어요 🥲{'\n'}검색 결과에서 ⭐를 눌러 추가하세요</Text>
              </View>
            }
          />
        )}

        {/* 직접 입력 탭 */}
        {region === '직접입력' && (
          <View style={lp.directWrap}>
            <StyledInput
              placeholder="장소명을 직접 입력해주세요"
              value={query}
              onChangeText={t => { setQuery(t); setEmptyHint(false); }}
              autoFocus
              returnKeyType="done"
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity
                style={[lp.searchBtn, { flex: 1, alignItems: 'center', padding: 12 }]}
                onPress={() => { if (query.trim()) selectAndClose(query.trim()); }}
              >
                <Text style={lp.searchBtnTxt}>확인</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[lp.favAddBtn, !query.trim() && { opacity: 0.4 }]}
                onPress={() => {
                  if (query.trim() && !favorites.includes(query.trim())) {
                    onAddFavorite(query.trim());
                  }
                }}
                disabled={!query.trim()}
              >
                <Text style={lp.favAddTxt}>⭐ 즐겨찾기</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* 지도 검색 탭 (국내 / 국외) */}
        {(region === '국내' || region === '국외') && (
          <>
            <View style={lp.searchRow}>
              <StyledInput
                style={{ flex: 1 }}
                placeholder={region === '국내' ? '예: 올림픽공원 테니스장' : 'e.g. Roland Garros Paris'}
                value={query}
                onChangeText={t => { setQuery(t); setEmptyHint(false); }}
                onSubmitEditing={search}
                returnKeyType="search"
              />
              <TouchableOpacity style={lp.searchBtn} onPress={search}>
                <Text style={lp.searchBtnTxt}>검색</Text>
              </TouchableOpacity>
            </View>

            {loading && <ActivityIndicator style={{ marginTop: 30 }} color="#2e7d32" />}
            {!!error && <Text style={lp.error}>{error}</Text>}
            {emptyHint && (
              <View style={lp.hintMsg}>
                <Text style={lp.hintTxt}>글자 입력 후 검색하세요. 어디에 계신지 몰라요 🥲</Text>
              </View>
            )}
            <FlatList
              data={results}
              keyExtractor={(_, i) => String(i)}
              contentContainerStyle={{ padding: 16 }}
              renderItem={({ item }) => {
                const place = `${item.name} (${item.address})`;
                const isFav = favorites.includes(place);
                return (
                  <View style={lp.resultItem}>
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => selectAndClose(place)}>
                      <Text style={lp.resultName}>{item.name}</Text>
                      <Text style={lp.resultAddr}>{item.address}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={lp.starBtn}
                      onPress={() => isFav ? onRemoveFavorite(place) : onAddFavorite(place)}
                    >
                      <Text style={[lp.starTxt, isFav && lp.starTxtActive]}>{isFav ? '⭐' : '☆'}</Text>
                    </TouchableOpacity>
                  </View>
                );
              }}
              ListEmptyComponent={
                !loading && query.length > 0 && !error
                  ? <Text style={lp.empty}>검색 결과가 없어요</Text>
                  : null
              }
            />
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

// ── 드래그 시간 피커 ──────────────────────────────────
function SpinnerColumn({
  value, onChange, max, label,
}: {
  value: number; onChange: (v: number) => void; max: number; label: string;
}) {
  const dragY = useRef(0);
  const baseVal = useRef(value);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dragY.current = 0;
        baseVal.current = value;
      },
      onPanResponderMove: (_, gs) => {
        const delta = Math.round((dragY.current - gs.dy) / 12);
        const next = (baseVal.current + delta + max + 1) % (max + 1);
        if (next !== value) onChange(next);
      },
    })
  ).current;

  const prev = (value - 1 + max + 1) % (max + 1);
  const next = (value + 1) % (max + 1);

  return (
    <View style={sp.col}>
      <Text style={sp.ghost}>{String(prev).padStart(2, '0')}</Text>
      <View style={sp.valueBox} {...panResponder.panHandlers}>
        <Text style={sp.value}>{String(value).padStart(2, '0')}</Text>
      </View>
      <Text style={sp.ghost}>{String(next).padStart(2, '0')}</Text>
      <Text style={sp.label}>{label}</Text>
    </View>
  );
}

function DurationPicker({
  hours, minutes, onChangeHours, onChangeMinutes,
}: {
  hours: number; minutes: number;
  onChangeHours: (h: number) => void; onChangeMinutes: (m: number) => void;
}) {
  return (
    <View style={sp.wrap}>
      <SpinnerColumn value={hours}   onChange={onChangeHours}   max={23} label="시간" />
      <Text style={sp.colon}>:</Text>
      <SpinnerColumn value={minutes} onChange={onChangeMinutes} max={59} label="분" />
    </View>
  );
}

// ── 날짜 피커 ─────────────────────────────────────────
function DateSpinnerColumn({
  value, onChange, min, max, label, format,
}: {
  value: number; onChange: (v: number) => void;
  min: number; max: number; label: string;
  format?: (v: number) => string;
}) {
  const range = max - min + 1;
  const dragY = useRef(0);
  const baseVal = useRef(value);
  const fmt = format ?? (v => String(v).padStart(2, '0'));

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { dragY.current = 0; baseVal.current = value; },
      onPanResponderMove: (_, gs) => {
        const delta = Math.round((dragY.current - gs.dy) / 12);
        const next = min + ((baseVal.current - min + delta % range + range) % range);
        if (next !== value) onChange(next);
      },
    })
  ).current;

  const prev = min + ((value - min - 1 + range) % range);
  const next = min + ((value - min + 1) % range);

  return (
    <View style={sp.col}>
      <Text style={sp.ghost}>{fmt(prev)}</Text>
      <View style={sp.valueBox} {...panResponder.panHandlers}>
        <Text style={sp.value}>{fmt(value)}</Text>
      </View>
      <Text style={sp.ghost}>{fmt(next)}</Text>
      <Text style={sp.label}>{label}</Text>
    </View>
  );
}

function DatePicker({
  year, month, day, onChangeYear, onChangeMonth, onChangeDay,
}: {
  year: number; month: number; day: number;
  onChangeYear: (v: number) => void;
  onChangeMonth: (v: number) => void;
  onChangeDay: (v: number) => void;
}) {
  const curYear = new Date().getFullYear();
  const daysInMonth = new Date(year, month, 0).getDate();
  const clampedDay = Math.min(day, daysInMonth);
  if (clampedDay !== day) onChangeDay(clampedDay);

  return (
    <View style={sp.wrap}>
      <DateSpinnerColumn
        value={year} onChange={onChangeYear}
        min={curYear - 2} max={curYear + 1}
        label="년" format={v => String(v)}
      />
      <Text style={sp.colon} />
      <DateSpinnerColumn
        value={month} onChange={onChangeMonth}
        min={1} max={12} label="월"
      />
      <Text style={sp.colon} />
      <DateSpinnerColumn
        value={day} onChange={onChangeDay}
        min={1} max={daysInMonth} label="일"
      />
    </View>
  );
}

// ── 달력 피커 ─────────────────────────────────────────
function CalendarPicker({
  year, month, day, onSelect, rangeAnchor, disableBefore,
}: {
  year: number; month: number; day: number;
  onSelect: (y: number, m: number, d: number) => void;
  rangeAnchor?: { y: number; m: number; d: number } | null;
  disableBefore?: { y: number; m: number; d: number } | null;
}) {
  const [viewYear,  setViewYear]  = useState(rangeAnchor?.y ?? year);
  const [viewMonth, setViewMonth] = useState(rangeAnchor?.m ?? month);

  function prevMonth() {
    if (viewMonth === 1) { setViewMonth(12); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 12) { setViewMonth(1); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
  }

  const dn = (y: number, m: number, d: number) => y * 10000 + m * 100 + d;

  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
  const firstDow    = new Date(viewYear, viewMonth - 1, 1).getDay();

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const todayObj   = new Date();
  const selNum     = dn(year, month, day);
  const anchorNum  = rangeAnchor ? dn(rangeAnchor.y, rangeAnchor.m, rangeAnchor.d) : null;
  const disableNum = disableBefore ? dn(disableBefore.y, disableBefore.m, disableBefore.d) : null;

  const rangeMin = anchorNum !== null ? Math.min(anchorNum, selNum) : null;
  const rangeMax = anchorNum !== null ? Math.max(anchorNum, selNum) : null;

  return (
    <View style={cal.wrap}>
      {/* 시작일 표시 배너 */}
      {rangeAnchor && (
        <View style={cal.anchorBanner}>
          <Text style={cal.anchorBannerTxt}>
            📅 시작일: {rangeAnchor.y}. {rangeAnchor.m}. {rangeAnchor.d}.
          </Text>
        </View>
      )}
      <View style={cal.header}>
        <TouchableOpacity style={cal.navBtn} onPress={prevMonth}>
          <Text style={cal.navTxt}>‹</Text>
        </TouchableOpacity>
        <Text style={cal.monthTitle}>{viewYear}년 {viewMonth}월</Text>
        <TouchableOpacity style={cal.navBtn} onPress={nextMonth}>
          <Text style={cal.navTxt}>›</Text>
        </TouchableOpacity>
      </View>
      <View style={cal.row}>
        {['일','월','화','수','목','금','토'].map((lbl, i) => (
          <Text key={lbl} style={[cal.dayLabel, i === 0 && cal.sun, i === 6 && cal.sat]}>{lbl}</Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, wi) => (
        <View key={wi} style={cal.row}>
          {cells.slice(wi * 7, wi * 7 + 7).map((d, ci) => {
            if (d === null) return <View key={ci} style={cal.cell} />;
            const cellNum   = dn(viewYear, viewMonth, d);
            const isSel     = cellNum === selNum;
            const isAnch    = anchorNum !== null && cellNum === anchorNum;
            const isInRange = rangeMin !== null && rangeMax !== null && cellNum > rangeMin && cellNum < rangeMax;
            const isDisabled = disableNum !== null && cellNum < disableNum;
            const isToday   = viewYear === todayObj.getFullYear() && viewMonth === todayObj.getMonth() + 1 && d === todayObj.getDate();
            return (
              <TouchableOpacity
                key={ci}
                style={[
                  cal.cell,
                  isInRange && cal.rangeInner,
                  (isSel || isAnch) && cal.selectedCell,
                  isAnch && cal.anchorCell,
                ]}
                onPress={() => !isDisabled && onSelect(viewYear, viewMonth, d)}
                disabled={isDisabled}
              >
                <Text style={[
                  cal.cellTxt,
                  ci === 0 && cal.sun,
                  ci === 6 && cal.sat,
                  isToday && !isSel && !isAnch && cal.todayTxt,
                  (isSel || isAnch) && cal.selectedTxt,
                  isDisabled && cal.disabledTxt,
                ]}>
                  {d}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// ── 커스텀 입력 (이탤릭 placeholder) ─────────────────
function StyledInput({
  value, onChangeText, placeholder, multiline, returnKeyType, autoFocus, onSubmitEditing, style,
}: {
  value: string; onChangeText: (t: string) => void; placeholder?: string;
  multiline?: boolean; returnKeyType?: 'done' | 'search'; autoFocus?: boolean;
  onSubmitEditing?: () => void; style?: object;
}) {
  return (
    <View style={[{ position: 'relative' }, style]}>
      <TextInput
        style={[s.input, style]}
        value={value}
        onChangeText={onChangeText}
        placeholder=""
        multiline={multiline}
        returnKeyType={returnKeyType}
        autoFocus={autoFocus}
        onSubmitEditing={onSubmitEditing}
      />
      {!value && placeholder ? (
        <Text style={s.inputPlaceholder} pointerEvents="none">{placeholder}</Text>
      ) : null}
    </View>
  );
}

// ── 세트 블록 ─────────────────────────────────────────
function SetBlock({
  index, set, onChange, onDelete,
}: {
  index: number; set: SetScore;
  onChange: (s: SetScore) => void; onDelete: () => void;
}) {
  const myWon  = set.my  === '승';
  const oppWon = set.opp === '승';
  const myLocked  = oppWon;
  const oppLocked = myWon;

  const flashAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.5)).current;

  function triggerFlash() {
    flashAnim.setValue(1);
    scaleAnim.setValue(0.5);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(flashAnim, { toValue: 1, duration: 0, useNativeDriver: true }),
        Animated.delay(700),
        Animated.timing(flashAnim, { toValue: 0, duration: 400, useNativeDriver: true }),
      ]),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }),
    ]).start();
  }

  return (
    <View style={s.setBlock}>
      <View style={s.setHeader}>
        <Text style={s.setTitle}>Set {index + 1}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ alignItems: 'center' }}>
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
              onPress={() => {
                const next = !set.deuce;
                onChange({ ...set, deuce: next });
                if (next) triggerFlash();
              }}
            >
              <Text style={[s.deuceIcon, set.deuce && s.deuceIconActive]}>⚡</Text>
              <Text style={[s.deuceTxt, set.deuce && s.deuceTxtActive]}>듀스</Text>
            </TouchableOpacity>
            <Animated.Text style={[s.deuceFlash, { opacity: flashAnim, transform: [{ scale: scaleAnim }] }]}>
              듀스!
            </Animated.Text>
          </View>
          <TouchableOpacity onPress={onDelete}><Text style={s.delTxt}>✕</Text></TouchableOpacity>
        </View>
      </View>

      <View style={s.setGames}>
        {/* 나 */}
        <View style={s.setScore}>
          <View style={s.setWinRow}>
            <Text style={s.sideLabel}>나</Text>
            {myWon && <Text style={s.winBadge}>✓</Text>}
          </View>
          <View style={s.stepper}>
            <TouchableOpacity style={s.step} onPress={() => onChange({ ...set, my: prevPt(set.my) })}>
              <Text style={s.stepTxt}>−</Text>
            </TouchableOpacity>
            <Text style={[s.stepVal, myWon && s.stepValWin]}>{set.my === '승' ? 'Game' : set.my}</Text>
            <TouchableOpacity
              style={[s.step, (myLocked && set.my === 40) && s.stepDisabled]}
              onPress={() => { if (!(myLocked && set.my === 40)) onChange({ ...set, my: nextPt(set.my) }); }}
            >
              <Text style={[s.stepTxt, (myLocked && set.my === 40) && s.stepTxtDisabled]}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={s.setVs}>:</Text>

        {/* 상대 */}
        <View style={s.setScore}>
          <View style={s.setWinRow}>
            <Text style={s.sideLabel}>상대</Text>
            {oppWon && <Text style={s.winBadge}>✓</Text>}
          </View>
          <View style={s.stepper}>
            <TouchableOpacity style={s.step} onPress={() => onChange({ ...set, opp: prevPt(set.opp) })}>
              <Text style={s.stepTxt}>−</Text>
            </TouchableOpacity>
            <Text style={[s.stepVal, oppWon && s.stepValWin]}>{set.opp === '승' ? 'Game' : set.opp}</Text>
            <TouchableOpacity
              style={[s.step, (oppLocked && set.opp === 40) && s.stepDisabled]}
              onPress={() => { if (!(oppLocked && set.opp === 40)) onChange({ ...set, opp: nextPt(set.opp) }); }}
            >
              <Text style={[s.stepTxt, (oppLocked && set.opp === 40) && s.stepTxtDisabled]}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

    </View>
  );
}

// ── 경기 카드 (스와이프 → 상세) ──────────────────────
function MatchCard({ item, onSelect, onEdit }: {
  item: Match;
  onSelect: () => void;
  onEdit: () => void;
}) {
  const res = (item.type === '랠리' || item.type === '기타') ? item.type : matchResult(item.sets);
  const isItemRally = item.type === '랠리' || item.type === '기타';
  const accentColor = res === '승' ? GREEN : res === '패' ? RED : GRAY;
  const disp = (v: SetPt) => v === '승' ? 'G' : String(v);

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 8 && Math.abs(gs.dy) < 30,
    onPanResponderRelease: (_, gs) => { if (gs.dx < -50) onSelect(); },
  })).current;

  return (
    <View style={[s.card, { borderLeftColor: accentColor }]} {...pan.panHandlers}>
      <View style={s.cardTop}>
        <TouchableOpacity style={{ flex: 1 }} onPress={onSelect} activeOpacity={0.7}>
          <Text style={s.cardDate}>{item.date}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <Text style={s.cardType}>{item.type}</Text>
            <Text style={[s.badge, res === '승' ? s.win : res === '패' ? s.lose : s.neutral]}>{res}</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity onPress={onEdit} style={s.editBtn}>
          <Text style={s.editBtnTxt}>수정</Text>
        </TouchableOpacity>
      </View>
      <TouchableOpacity onPress={onSelect} activeOpacity={0.7}>
        {(item.location || item.duration) && (
          <View style={s.cardMeta}>
            {item.location ? <Text style={s.cardSub} numberOfLines={1}>📍 {item.location}</Text> : null}
            {item.location && item.duration ? <Text style={s.cardMetaDot}> · </Text> : null}
            {item.duration ? <Text style={s.cardSub}>⏱ {item.duration}</Text> : null}
          </View>
        )}
        {!isItemRally && item.sets.length > 0 && (
          <View style={s.setBoxRow}>
            {item.sets.map((st, i) => {
              const myWon  = st.my  === '승';
              const oppWon = st.opp === '승';
              return (
                <View key={i} style={[s.setBox, myWon ? s.setBoxWin : oppWon ? s.setBoxLose : s.setBoxNeutral]}>
                  <Text style={[s.setBoxTxt, myWon ? s.setBoxTxtWin : oppWon ? s.setBoxTxtLose : s.setBoxTxtNeutral]}>
                    {disp(st.my)}–{disp(st.opp)}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </TouchableOpacity>
    </View>
  );
}

// ── 경기 상세 모달 ─────────────────────────────────────
function MatchDetailModal({ match, onClose, onEdit }: {
  match: Match;
  onClose: () => void;
  onEdit: () => void;
}) {
  const isRally = match.type === '랠리' || match.type === '기타';
  const res = isRally ? match.type : matchResult(match.sets);
  const accentColor = res === '승' ? GREEN : res === '패' ? RED : GRAY;
  const myWins  = match.sets.filter(s => s.my  === '승').length;
  const oppWins = match.sets.filter(s => s.opp === '승').length;
  const disp = (v: SetPt) => v === '승' ? 'Game' : String(v);
  const hasSetResult = match.sets.some(s => s.my === '승' || s.opp === '승');

  return (
    <Modal visible animationType="slide">
      <SafeAreaView style={{ flex: 1, backgroundColor: '#f5f5f5' }}>
        <View style={det.header}>
          <Text style={det.title}>경기 상세</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={det.close}>닫기</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={det.content}>
          {/* 요약 카드 */}
          <View style={[det.summaryCard, { borderTopColor: accentColor }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={det.summaryType}>{match.type}</Text>
              <Text style={[s.badge, res === '승' ? s.win : res === '패' ? s.lose : s.neutral]}>{res}</Text>
            </View>
            <Text style={det.summaryDate}>{match.date}</Text>
          </View>

          {/* 기본 정보 */}
          {(match.location || match.duration) && (
            <View style={det.section}>
              {match.location ? (
                <View style={det.infoRow}>
                  <Text style={det.infoIcon}>📍</Text>
                  <Text style={det.infoTxt}>{match.location}</Text>
                </View>
              ) : null}
              {match.duration ? (
                <View style={[det.infoRow, { marginBottom: 0 }]}>
                  <Text style={det.infoIcon}>⏱</Text>
                  <Text style={det.infoTxt}>{match.duration}</Text>
                </View>
              ) : null}
            </View>
          )}

          {/* 세트 기록 */}
          {!isRally && match.sets.length > 0 && (
            <View style={det.section}>
              <Text style={det.sectionTitle}>세트 기록</Text>
              {match.sets.map((set, i) => {
                const myWon  = set.my  === '승';
                const oppWon = set.opp === '승';
                return (
                  <View key={i} style={det.setRow}>
                    <Text style={det.setLabel}>Set {i + 1}</Text>
                    <View style={det.setScoreWrap}>
                      <View style={[det.setScoreBox, myWon && det.setBoxW]}>
                        <Text style={det.setScoreBoxLabel}>나</Text>
                        <Text style={[det.setScoreBoxVal, myWon && det.setValW]}>{disp(set.my)}</Text>
                      </View>
                      <Text style={det.setVs}>:</Text>
                      <View style={[det.setScoreBox, oppWon && det.setBoxL]}>
                        <Text style={det.setScoreBoxLabel}>상대</Text>
                        <Text style={[det.setScoreBoxVal, oppWon && det.setValL]}>{disp(set.opp)}</Text>
                      </View>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      {set.deuce && <Text style={det.deuceTag}>⚡ 듀스</Text>}
                      <Text style={[det.setResultTxt, myWon ? det.setResultW : oppWon ? det.setResultL : det.setResultN]}>
                        {myWon ? '✓ 승' : oppWon ? '✗ 패' : '–'}
                      </Text>
                    </View>
                  </View>
                );
              })}
              {hasSetResult && (
                <View style={det.totalRow}>
                  <Text style={det.totalLabel}>세트 합계</Text>
                  <Text style={det.totalScore}>나 {myWins}  :  상대 {oppWins}</Text>
                </View>
              )}
            </View>
          )}
        </ScrollView>

        <View style={det.footer}>
          <TouchableOpacity style={det.editBtn} onPress={onEdit}>
            <Text style={det.editBtnTxt}>수정하기</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

// ── 메인 달력 (기록 목록 상단) ────────────────────────
function MainCalendar({ viewYear, viewMonth, onChangeMonth, selectedDate, onSelect, recordDays, rangeStart, rangeEnd }: {
  viewYear: number; viewMonth: number;
  onChangeMonth: (y: number, m: number) => void;
  selectedDate: { y: number; m: number; d: number } | null;
  onSelect: (y: number, m: number, d: number) => void;
  recordDays: Set<number>;
  rangeStart?: { y: number; m: number; d: number } | null;
  rangeEnd?:   { y: number; m: number; d: number } | null;
}) {
  function prev() {
    if (viewMonth === 1) onChangeMonth(viewYear - 1, 12);
    else onChangeMonth(viewYear, viewMonth - 1);
  }
  function next() {
    if (viewMonth === 12) onChangeMonth(viewYear + 1, 1);
    else onChangeMonth(viewYear, viewMonth + 1);
  }

  const dn = (y: number, m: number, d: number) => y * 10000 + m * 100 + d;

  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
  const firstDow    = new Date(viewYear, viewMonth - 1, 1).getDay();
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const todayObj  = new Date();
  const startNum  = rangeStart ? dn(rangeStart.y, rangeStart.m, rangeStart.d) : null;
  const endNum    = rangeEnd   ? dn(rangeEnd.y,   rangeEnd.m,   rangeEnd.d)   : null;
  const isSelected = (d: number) => selectedDate !== null && viewYear === selectedDate.y && viewMonth === selectedDate.m && d === selectedDate.d;

  return (
    <View style={mc.wrap}>
      <View style={mc.header}>
        <TouchableOpacity style={mc.navBtn} onPress={prev}>
          <Text style={mc.navTxt}>‹</Text>
        </TouchableOpacity>
        <Text style={mc.monthTitle}>{viewYear}년 {viewMonth}월</Text>
        <TouchableOpacity style={mc.navBtn} onPress={next}>
          <Text style={mc.navTxt}>›</Text>
        </TouchableOpacity>
      </View>
      <View style={mc.row}>
        {['일','월','화','수','목','금','토'].map((lbl, i) => (
          <Text key={lbl} style={[mc.dayLabel, i === 0 && mc.sun, i === 6 && mc.sat]}>{lbl}</Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, wi) => (
        <View key={wi} style={mc.row}>
          {cells.slice(wi * 7, wi * 7 + 7).map((d, ci) => {
            if (d === null) return <View key={ci} style={mc.cell} />;
            const cellNum   = dn(viewYear, viewMonth, d);
            const sel       = isSelected(d);
            const isToday   = viewYear === todayObj.getFullYear() && viewMonth === todayObj.getMonth() + 1 && d === todayObj.getDate();
            const hasRec    = recordDays.has(d);
            const isRangeS  = startNum !== null && cellNum === startNum;
            const isRangeE  = endNum   !== null && cellNum === endNum;
            const isInRange = startNum !== null && endNum !== null && cellNum > startNum && cellNum < endNum;
            return (
              <TouchableOpacity
                key={ci}
                style={[
                  mc.cell,
                  isInRange && mc.rangeInner,
                  (isRangeS || isRangeE) && mc.rangeEndCell,
                  sel && !isRangeS && !isRangeE && mc.selectedCell,
                  isToday && !sel && !isRangeS && !isRangeE && mc.todayCell,
                ]}
                onPress={() => onSelect(viewYear, viewMonth, d)}
              >
                <Text style={[
                  mc.cellTxt,
                  ci === 0 && mc.sun,
                  ci === 6 && mc.sat,
                  sel && !isRangeS && !isRangeE && mc.selectedTxt,
                  (isRangeS || isRangeE) && mc.selectedTxt,
                ]}>
                  {d}
                </Text>
                {hasRec
                  ? <View style={(sel || isRangeS || isRangeE) ? mc.dotSel : isInRange ? mc.dotRange : mc.dot} />
                  : <View style={mc.dotEmpty} />
                }
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// ── 메인 앱 ───────────────────────────────────────────
type FilterMode = 'all' | 'date' | 'range';
type DateObj = { y: number; m: number; d: number };

export default function App() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [modal, setModal] = useState(false);

  // 달력 / 필터 상태
  const today = new Date();
  const [calYear,  setCalYear]  = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth() + 1);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [filterDate, setFilterDate] = useState<DateObj | null>(null);
  const [rangeStart, setRangeStart] = useState<DateObj | null>(null);
  const [rangeEnd,   setRangeEnd]   = useState<DateObj | null>(null);
  const [rangeTarget, setRangeTarget] = useState<'start' | 'end' | null>(null);

  // 폼 상태
  const [type, setType]         = useState<MatchType | null>(null);
  const [dateYear,  setDateYear]  = useState(today.getFullYear());
  const [dateMonth, setDateMonth] = useState(today.getMonth() + 1);
  const [dateDay,   setDateDay]   = useState(today.getDate());
  const [location, setLocation] = useState('');
  const [durationHours, setDurationHours]     = useState(0);
  const [durationMinutes, setDurationMinutes] = useState(0);
  const [durationDirect, setDurationDirect]   = useState('');
  const [durationManual, setDurationManual]   = useState(false);

  const [dateConfirmed,   setDateConfirmed]   = useState(false);
  const [datePickerMode,  setDatePickerMode]  = useState<'calendar' | 'spinner'>('calendar');

  const [sets, setSets]         = useState<SetScore[]>([]);
  const [locationModal, setLocationModal] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  function resetForm() {
    setType(null); setLocation('');
    const t = new Date();
    setDateYear(t.getFullYear()); setDateMonth(t.getMonth() + 1); setDateDay(t.getDate());
    setDateConfirmed(false); setDatePickerMode('calendar');
    setDurationHours(0); setDurationMinutes(0);
    setDurationDirect(''); setDurationManual(false);
    setSets([]); setEditingId(null);
  }

  function startEdit(item: Match) {
    setEditingId(item.id);
    setType(item.type);
    const dm = item.date.match(/(\d+)\. (\d+)\. (\d+)\./);
    if (dm) { setDateYear(+dm[1]); setDateMonth(+dm[2]); setDateDay(+dm[3]); }
    setDateConfirmed(true); setDatePickerMode('calendar');
    setLocation(item.location);
    const dur = item.duration.match(/(\d+)시간 (\d+)분/);
    if (dur) { setDurationHours(+dur[1]); setDurationMinutes(+dur[2]); }
    else { setDurationHours(0); setDurationMinutes(0); }
    setDurationDirect(''); setDurationManual(false);
    setSets(item.sets);
    setModal(true);
  }

  function save() {
    const [dh, dm] = durationDirect.split(':').map(n => parseInt(n) || 0);
    const duration = durationManual
      ? (dh > 0 || dm > 0 ? `${dh}시간 ${dm}분` : '')
      : (durationHours > 0 || durationMinutes > 0)
        ? `${durationHours}시간 ${durationMinutes}분`
        : '';
    const m: Match = {
      id: editingId ?? Date.now().toString(),
      date: `${dateYear}. ${dateMonth}. ${dateDay}.`,
      type: type!, location, duration, sets,
    };
    setMatches(editingId
      ? matches.map(x => x.id === editingId ? m : x)
      : [m, ...matches]
    );
    resetForm();
    setModal(false);
  }

  const addSet = () => {
    setSets(prev => [...prev, emptySet()]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
  };
  const updateSet = (i: number, s: SetScore) => setSets(sets.map((os, idx) => idx === i ? s : os));
  const deleteSet = (i: number) => setSets(sets.filter((_, idx) => idx !== i));

  const isRally = type === '랠리' || type === '기타';
  const typeSelected = type !== null;

  function parseDateObj(dateStr: string): DateObj | null {
    const dm = dateStr.match(/(\d+)\. (\d+)\. (\d+)\./);
    return dm ? { y: +dm[1], m: +dm[2], d: +dm[3] } : null;
  }

  const filteredMatches = (() => {
    if (filterMode === 'date' && filterDate) {
      return matches.filter(m => {
        const d = parseDateObj(m.date);
        return d && d.y === filterDate.y && d.m === filterDate.m && d.d === filterDate.d;
      });
    }
    if (filterMode === 'range' && rangeStart && rangeEnd) {
      const s = new Date(rangeStart.y, rangeStart.m - 1, rangeStart.d).getTime();
      const e = new Date(rangeEnd.y,   rangeEnd.m - 1,   rangeEnd.d).getTime();
      return matches.filter(m => {
        const d = parseDateObj(m.date);
        if (!d) return false;
        const t = new Date(d.y, d.m - 1, d.d).getTime();
        return t >= s && t <= e;
      });
    }
    return matches;
  })();

  const recordDaysInView = new Set<number>(
    matches.flatMap(m => {
      const d = parseDateObj(m.date);
      return d && d.y === calYear && d.m === calMonth ? [d.d] : [];
    })
  );

  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="auto" />
      <View style={s.topBar}>
        <Text style={s.title}>🎾 테니스 기록</Text>
        <TouchableOpacity style={s.addBtn} onPress={() => setModal(true)}>
          <Text style={s.addBtnTxt}>+ 기록</Text>
        </TouchableOpacity>
      </View>

      {/* 기록 목록 */}
      <FlatList
        data={filteredMatches}
        keyExtractor={m => m.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}
        ListHeaderComponent={
          <View style={{ marginHorizontal: -16, marginBottom: 8 }}>
            {/* 메인 달력 */}
            <MainCalendar
              viewYear={calYear} viewMonth={calMonth}
              onChangeMonth={(y, m) => { setCalYear(y); setCalMonth(m); }}
              selectedDate={filterMode === 'date' ? filterDate : null}
              onSelect={(y, m, d) => {
                if (filterDate && filterDate.y === y && filterDate.m === m && filterDate.d === d) {
                  setFilterMode('all'); setFilterDate(null);
                } else {
                  setFilterDate({ y, m, d }); setFilterMode('date');
                }
              }}
              recordDays={recordDaysInView}
              rangeStart={filterMode === 'range' ? rangeStart : null}
              rangeEnd={filterMode === 'range' ? rangeEnd : null}
            />
            {/* 필터 바 */}
            <View style={mc.filterBar}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  style={[mc.filterBtn, filterMode === 'all' && mc.filterBtnActive]}
                  onPress={() => { setFilterMode('all'); setFilterDate(null); setRangeStart(null); setRangeEnd(null); }}
                >
                  <Text style={[mc.filterBtnTxt, filterMode === 'all' && mc.filterBtnTxtActive]}>전체</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[mc.filterBtn, filterMode === 'range' && mc.filterBtnActive]}
                  onPress={() => {
                    if (filterMode === 'range') { setFilterMode('all'); setRangeStart(null); setRangeEnd(null); }
                    else { setFilterMode('range'); setFilterDate(null); }
                  }}
                >
                  <Text style={[mc.filterBtnTxt, filterMode === 'range' && mc.filterBtnTxtActive]}>기간 조회</Text>
                </TouchableOpacity>
              </View>
              <Text style={mc.filterCount}>{filteredMatches.length}건</Text>
            </View>
            {/* 기간 조회 - 시작일/종료일 선택 */}
            {filterMode === 'range' && (
              <View style={mc.rangeRow}>
                <TouchableOpacity style={[mc.rangeBtn, mc.rangeBtnStart, rangeStart && mc.rangeBtnFilled]} onPress={() => setRangeTarget('start')}>
                  <Text style={mc.rangeBtnLabel}>시작일</Text>
                  <Text style={[mc.rangeBtnTxt, !rangeStart && mc.rangeBtnPlaceholder]}>
                    {rangeStart ? `${rangeStart.y}. ${rangeStart.m}. ${rangeStart.d}.` : '선택하세요'}
                  </Text>
                </TouchableOpacity>
                <Text style={mc.rangeSep}>→</Text>
                <TouchableOpacity
                  style={[mc.rangeBtn, mc.rangeBtnEnd, rangeEnd && mc.rangeBtnFilled, !rangeStart && mc.rangeBtnDisabled]}
                  onPress={() => rangeStart && setRangeTarget('end')}
                  disabled={!rangeStart}
                >
                  <Text style={mc.rangeBtnLabel}>종료일</Text>
                  <Text style={[mc.rangeBtnTxt, !rangeEnd && mc.rangeBtnPlaceholder, !rangeStart && mc.rangeBtnPlaceholder]}>
                    {rangeEnd ? `${rangeEnd.y}. ${rangeEnd.m}. ${rangeEnd.d}.` : rangeStart ? '선택하세요' : '시작일 먼저'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <MatchCard
            item={item}
            onSelect={() => setSelectedMatch(item)}
            onEdit={() => startEdit(item)}
          />
        )}
        ListEmptyComponent={<Text style={s.empty}>아직 기록된 경기가 없어요</Text>}
      />

      {/* 상세 조회 모달 */}
      {selectedMatch && (
        <MatchDetailModal
          match={selectedMatch}
          onClose={() => setSelectedMatch(null)}
          onEdit={() => { setSelectedMatch(null); startEdit(selectedMatch); }}
        />
      )}

      {/* 기간 조회 달력 팝업 */}
      <Modal visible={rangeTarget !== null} animationType="fade" transparent>
        <View style={popup.overlay}>
          <View style={popup.sheet}>
            <View style={popup.handle} />
            <View style={popup.header}>
              <Text style={popup.title}>{rangeTarget === 'start' ? '시작일 선택' : '종료일 선택'}</Text>
              <TouchableOpacity onPress={() => setRangeTarget(null)} style={popup.closeBtn}>
                <Text style={popup.closeTxt}>✕</Text>
              </TouchableOpacity>
            </View>
            <CalendarPicker
              year={(rangeTarget === 'start' ? rangeStart?.y : (rangeEnd?.y ?? rangeStart?.y)) ?? today.getFullYear()}
              month={(rangeTarget === 'start' ? rangeStart?.m : (rangeEnd?.m ?? rangeStart?.m)) ?? today.getMonth() + 1}
              day={(rangeTarget === 'start' ? rangeStart?.d : (rangeEnd?.d ?? rangeStart?.d)) ?? today.getDate()}
              rangeAnchor={rangeTarget === 'end' ? rangeStart : null}
              disableBefore={rangeTarget === 'end' ? rangeStart : null}
              onSelect={(y, m, d) => {
                if (rangeTarget === 'start') {
                  setRangeStart({ y, m, d });
                  if (rangeEnd) {
                    const dn = (o: {y:number;m:number;d:number}) => o.y*10000+o.m*100+o.d;
                    if (dn({y,m,d}) > dn(rangeEnd)) setRangeEnd(null);
                  }
                } else {
                  setRangeEnd({ y, m, d });
                }
                setRangeTarget(null);
              }}
            />
          </View>
        </View>
      </Modal>

      {/* 입력 모달 */}
      <Modal visible={modal} animationType="slide">
        <SafeAreaView style={s.root}>
          <View style={s.topBar}>
            <Text style={s.title}>{editingId ? '경기 수정' : '새 경기 기록'}</Text>
            <TouchableOpacity onPress={() => { resetForm(); setModal(false); }}>
              <Text style={s.cancelTxt}>취소</Text>
            </TouchableOpacity>
          </View>

          <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={s.form}>

            {/* 경기 유형 */}
            <Text style={s.label}>경기 유형</Text>
            <View style={s.chips}>
              {MATCH_TYPES.map(t => (
                <TouchableOpacity key={t}
                  style={[s.chip, type === t && s.chipActive]}
                  onPress={() => setType(t)}>
                  <Text style={[s.chipTxt, type === t && s.chipTxtActive]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* 경기 날짜 */}
            {typeSelected && (
              <>
                <View style={s.labelRow}>
                  <Text style={s.label}>경기 날짜</Text>
                  {!dateConfirmed && (
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity
                        style={[s.modeBtn, datePickerMode === 'calendar' && s.modeBtnActive]}
                        onPress={() => setDatePickerMode('calendar')}
                      >
                        <Text style={[s.modeBtnTxt, datePickerMode === 'calendar' && s.modeBtnTxtActive]}>📅 달력</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[s.modeBtn, datePickerMode === 'spinner' && s.modeBtnActive]}
                        onPress={() => setDatePickerMode('spinner')}
                      >
                        <Text style={[s.modeBtnTxt, datePickerMode === 'spinner' && s.modeBtnTxtActive]}>🔢 스피너</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                {dateConfirmed ? (
                  <TouchableOpacity style={s.locationBtn} onPress={() => setDateConfirmed(false)}>
                    <Text style={s.locationTxt}>
                      📅 {dateYear}년 {dateMonth}월 {dateDay}일
                    </Text>
                    <Text style={s.locationArrow}>›</Text>
                  </TouchableOpacity>
                ) : datePickerMode === 'calendar' ? (
                  <CalendarPicker
                    year={dateYear} month={dateMonth} day={dateDay}
                    onSelect={(y, m, d) => {
                      setDateYear(y); setDateMonth(m); setDateDay(d);
                      setDateConfirmed(true);
                    }}
                  />
                ) : (
                  <>
                    <DatePicker
                      year={dateYear} month={dateMonth} day={dateDay}
                      onChangeYear={setDateYear} onChangeMonth={setDateMonth} onChangeDay={setDateDay}
                    />
                    <TouchableOpacity
                      style={[s.saveBtn, { marginTop: 10 }]}
                      onPress={() => setDateConfirmed(true)}
                    >
                      <Text style={s.saveTxt}>날짜 선택 완료</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}

            {/* 날짜 확정 후 나머지 항목 */}
            {typeSelected && dateConfirmed && (
              <>
                {/* 경기 위치 (선택) */}
                <Text style={s.label}>경기 위치 <Text style={s.optional}>(선택)</Text></Text>
                <TouchableOpacity style={s.locationBtn} onPress={() => setLocationModal(true)}>
                  <Text style={location ? s.locationTxt : s.locationPlaceholder} numberOfLines={1}>
                    {location || '📍 지도에서 검색'}
                  </Text>
                  {location ? (
                    <TouchableOpacity onPress={() => setLocation('')}>
                      <Text style={s.locationClear}>✕</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={s.locationArrow}>›</Text>
                  )}
                </TouchableOpacity>
                <LocationPickerModal
                  visible={locationModal}
                  onSelect={setLocation}
                  onClose={() => setLocationModal(false)}
                  favorites={favorites}
                  onAddFavorite={p => setFavorites(prev => prev.includes(p) ? prev : [...prev, p])}
                  onRemoveFavorite={p => setFavorites(prev => prev.filter(f => f !== p))}
                />

                {/* 경기 시간 (선택) */}
                <View style={s.labelRow}>
                  <Text style={s.label}>총 경기 시간 <Text style={s.optional}>(선택)</Text></Text>
                  <TouchableOpacity onPress={() => setDurationManual(v => !v)}>
                    <Text style={s.labelBtn}>
                      {durationManual ? '드래그 입력' : '직접 입력'}
                    </Text>
                  </TouchableOpacity>
                </View>
                {durationManual ? (
                  <View style={s.directTimeRow}>
                    <View style={s.directTimeField}>
                      <TextInput
                        style={s.directTimeInput}
                        value={durationDirect.split(':')[0] ?? ''}
                        onChangeText={v => {
                          const n = parseInt(v.replace(/[^0-9]/g, '')) || 0;
                          const h = String(Math.min(n, 23));
                          const m = durationDirect.split(':')[1] ?? '0';
                          setDurationDirect(`${h}:${m}`);
                        }}
                        keyboardType="numeric"
                        maxLength={2}
                        placeholder="0"
                        placeholderTextColor="#bbb"
                      />
                      <Text style={s.directTimeLabel}>시간</Text>
                    </View>
                    <Text style={s.directTimeColon}>:</Text>
                    <View style={s.directTimeField}>
                      <TextInput
                        style={s.directTimeInput}
                        value={durationDirect.split(':')[1] ?? ''}
                        onChangeText={v => {
                          const n = parseInt(v.replace(/[^0-9]/g, '')) || 0;
                          const m = String(Math.min(n, 59));
                          const h = durationDirect.split(':')[0] ?? '0';
                          setDurationDirect(`${h}:${m}`);
                        }}
                        keyboardType="numeric"
                        maxLength={2}
                        placeholder="0"
                        placeholderTextColor="#bbb"
                      />
                      <Text style={s.directTimeLabel}>분</Text>
                    </View>
                  </View>
                ) : (
                  <DurationPicker
                    hours={durationHours} minutes={durationMinutes}
                    onChangeHours={setDurationHours} onChangeMinutes={setDurationMinutes}
                  />
                )}

                {/* 세트 점수 (랠리/기타면 숨김) */}
                {!isRally && (
                  <>
                    <Text style={s.label}>세트 점수</Text>
                    {sets.map((st, i) => (
                      <SetBlock key={i} index={i} set={st}
                        onChange={ns => updateSet(i, ns)}
                        onDelete={() => deleteSet(i)} />
                    ))}
                    {sets.length < 12 ? (
                      <TouchableOpacity style={s.addSetBtn} onPress={addSet}>
                        <Text style={s.addSetTxt}>+ 세트 추가</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={s.maxSetMsg}>
                        <Text style={s.maxSetTxt}>
                          12세트 넘게 했다구요..?! 😢{'\n'}쉬었다가 새로운 경기로 기록해주세요 🙏
                        </Text>
                      </View>
                    )}
                  </>
                )}

                <TouchableOpacity style={s.saveBtn} onPress={save}>
                  <Text style={s.saveTxt}>{editingId ? '수정 완료' : '저장'}</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ── 스타일 ────────────────────────────────────────────
const GREEN = '#2e7d32';
const RED   = '#c62828';
const GRAY  = '#888';

const s = StyleSheet.create({
  root:       { flex: 1, backgroundColor: '#f5f5f5' },
  topBar:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  title:      { fontSize: 22, fontWeight: 'bold' },
  addBtn:     { backgroundColor: GREEN, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  addBtnTxt:  { color: '#fff', fontWeight: 'bold' },
  cancelTxt:  { color: RED, fontSize: 16 },
  form:       { padding: 16, paddingBottom: 40 },
  label:      { fontSize: 14, fontWeight: '600', color: '#333', marginTop: 16, marginBottom: 6 },
  labelRow:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 6 },
  labelBtn:   { fontSize: 13, color: GREEN, fontWeight: '600' },
  directTimeRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#ddd', padding: 16 },
  directTimeField: { alignItems: 'center' },
  directTimeInput: { fontSize: 32, fontWeight: 'bold', color: GREEN, textAlign: 'center', width: 70, backgroundColor: '#f0f7f0', borderRadius: 10, paddingVertical: 8 },
  directTimeLabel: { fontSize: 12, color: GRAY, marginTop: 4 },
  directTimeColon: { fontSize: 28, fontWeight: 'bold', color: '#ccc', marginBottom: 16 },
  optional:   { fontWeight: '400', color: GRAY },
  input:      { backgroundColor: '#fff', borderRadius: 8, padding: 10, fontSize: 15, borderWidth: 1, borderColor: '#ddd' },
  inputPlaceholder: { position: 'absolute', top: 10, left: 10, fontSize: 15, color: '#bbb', fontStyle: 'italic', pointerEvents: 'none' },

  // 칩
  chips:      { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip:       { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#ccc', backgroundColor: '#fff' },
  chipActive: { backgroundColor: GREEN, borderColor: GREEN },
  chipTxt:    { color: '#333', fontSize: 13 },
  chipTxtActive: { color: '#fff', fontWeight: 'bold' },

  // 세트
  setBlock:   { backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, marginTop: 6 },
  setHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  setTitle:   { fontWeight: 'bold', fontSize: 13 },
  setGames:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 4 },
  setScore:   { alignItems: 'center' },
  setVs:      { fontSize: 16, color: GRAY },
  stepper:    { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  step:       { backgroundColor: '#eee', width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepTxt:    { fontSize: 15, lineHeight: 20 },
  stepVal:     { fontSize: 16, fontWeight: 'bold', marginHorizontal: 8, minWidth: 36, textAlign: 'center' },
  stepValWin:  { color: GREEN },
  setWinRow:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  winBadge:       { fontSize: 14, color: GREEN, fontWeight: 'bold' },
  stepDisabled:    { backgroundColor: '#f5f5f5' },
  stepTxtDisabled: { color: '#ddd' },
  deuceIcon:       { fontSize: 14, color: '#aaa' },
  deuceIconActive: { color: '#f9a825' },
  deuceTxt:        { fontSize: 12, color: '#aaa' },
  deuceTxtActive:  { color: '#f9a825', fontWeight: 'bold' },
  deuceFlash:      { position: 'absolute', top: -18, fontSize: 12, fontWeight: 'bold', color: '#f9a825', width: 40, textAlign: 'center' },
  addSetBtn:   { marginTop: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: GREEN, borderStyle: 'dashed', alignItems: 'center' },
  addSetTxt:   { color: GREEN, fontWeight: 'bold' },
  maxSetMsg:   { marginTop: 10, padding: 14, borderRadius: 8, backgroundColor: '#fff3e0', alignItems: 'center' },
  maxSetTxt:   { color: '#e65100', fontSize: 13, textAlign: 'center', lineHeight: 20 },

  sideLabel:  { fontSize: 11, color: GRAY, marginBottom: 2, textAlign: 'center' },
  delBtn:     { position: 'absolute', top: 8, right: 0 },
  delTxt:     { color: '#ccc', fontSize: 14 },

  // 저장 버튼
  saveBtn:    { backgroundColor: GREEN, borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 24 },
  saveTxt:    { color: '#fff', fontWeight: 'bold', fontSize: 16 },

  // 수정 버튼
  editBtn:    { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  editBtnTxt: { fontSize: 12, color: '#bbb' },

  // 카드
  card:         { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, borderLeftWidth: 4, borderLeftColor: GRAY },
  cardTop:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardDate:     { color: '#bbb', fontSize: 11, letterSpacing: 0.3 },
  badge:        { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, fontWeight: 'bold', fontSize: 12 },
  win:          { backgroundColor: '#e8f5e9', color: GREEN },
  lose:         { backgroundColor: '#ffebee', color: RED },
  neutral:      { backgroundColor: '#eeeeee', color: GRAY },
  cardType:     { fontSize: 15, fontWeight: '700', color: '#222' },
  cardMeta:     { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 8 },
  cardMetaDot:  { color: '#ddd', fontSize: 13 },
  cardSub:      { color: GRAY, fontSize: 13 },
  setBoxRow:    { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  setBox:       { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6 },
  setBoxWin:    { backgroundColor: '#e8f5e9' },
  setBoxLose:   { backgroundColor: '#ffebee' },
  setBoxNeutral:{ backgroundColor: '#f0f0f0' },
  setBoxTxt:    { fontSize: 13, fontWeight: '600' },
  setBoxTxtWin: { color: GREEN },
  setBoxTxtLose:{ color: RED },
  setBoxTxtNeutral: { color: GRAY },
  empty:        { textAlign: 'center', color: '#aaa', marginTop: 60, fontSize: 15 },

  // 날짜 모드 토글 버튼
  modeBtn:        { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: '#ccc', backgroundColor: '#fff' },
  modeBtnActive:  { backgroundColor: GREEN, borderColor: GREEN },
  modeBtnTxt:     { fontSize: 12, color: '#666' },
  modeBtnTxtActive: { color: '#fff', fontWeight: 'bold' },

  // 위치 버튼
  locationBtn:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fff', borderRadius: 8, padding: 10, borderWidth: 1, borderColor: '#ddd' },
  locationTxt:         { flex: 1, fontSize: 15, color: '#333' },
  locationPlaceholder: { flex: 1, fontSize: 15, color: '#aaa' },
  locationClear:       { color: '#aaa', fontSize: 16, paddingLeft: 8 },
  locationArrow:       { color: '#aaa', fontSize: 20 },
});

// ── DurationPicker 스타일 ─────────────────────────────
const sp = StyleSheet.create({
  wrap:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#ddd', paddingVertical: 6, gap: 8 },
  col:      { alignItems: 'center', width: 70 },
  valueBox: { backgroundColor: '#f0f7f0', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 16, marginVertical: 2 },
  value:    { fontSize: 24, fontWeight: 'bold', color: '#2e7d32' },
  ghost:    { fontSize: 14, color: '#ccc', fontWeight: '500' },
  label:    { fontSize: 11, color: '#888', marginTop: 2 },
  colon:    { fontSize: 22, fontWeight: 'bold', color: '#ccc', marginBottom: 12 },
});

// ── LocationPicker 전용 스타일 ─────────────────────────
const lp = StyleSheet.create({
  header:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderColor: '#eee' },
  title:         { fontSize: 18, fontWeight: 'bold' },
  close:         { color: '#c62828', fontSize: 16 },
  toggle:        { flexDirection: 'row', margin: 16, gap: 8 },
  toggleBtn:     { flex: 1, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#ccc', alignItems: 'center' },
  toggleActive:  { backgroundColor: '#2e7d32', borderColor: '#2e7d32' },
  toggleTxt:     { color: '#333', fontSize: 14 },
  toggleTxtActive: { color: '#fff', fontWeight: 'bold' },
  searchRow:     { flexDirection: 'row', marginHorizontal: 16, gap: 8 },
  searchInput:   { flex: 1, borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15, backgroundColor: '#fff' },
  searchBtn:     { backgroundColor: '#2e7d32', borderRadius: 8, paddingHorizontal: 16, justifyContent: 'center' },
  searchBtnTxt:  { color: '#fff', fontWeight: 'bold' },
  resultItem:    { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#eee' },
  resultName:    { fontSize: 15, fontWeight: '600', color: '#333' },
  resultAddr:    { fontSize: 13, color: '#888', marginTop: 2 },
  error:         { color: '#c62828', textAlign: 'center', margin: 16 },
  empty:         { textAlign: 'center', color: '#aaa', marginTop: 40 },
  directWrap:    { margin: 16 },
  directInput:   { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 15, backgroundColor: '#fff' },
  hintMsg:       { marginHorizontal: 16, marginTop: 20, padding: 14, borderRadius: 8, backgroundColor: '#fff3e0', alignItems: 'center' },
  hintTxt:       { color: '#e65100', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  // 즐겨찾기
  favItem:       { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#eee' },
  favName:       { fontSize: 14, color: '#333', fontWeight: '500' },
  favRemoveBtn:  { padding: 6 },
  favRemoveTxt:  { color: '#ccc', fontSize: 16 },
  favAddBtn:     { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: '#f9a825', backgroundColor: '#fffde7', alignItems: 'center', justifyContent: 'center' },
  favAddTxt:     { fontSize: 13, color: '#f57f17', fontWeight: '600' },
  starBtn:       { padding: 8 },
  starTxt:       { fontSize: 18, color: '#ddd' },
  starTxtActive: { color: '#f9a825' },
});

// ── 상세 모달 스타일 ──────────────────────────────────
const det = StyleSheet.create({
  header:           { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#eee' },
  title:            { fontSize: 18, fontWeight: 'bold' },
  close:            { color: RED, fontSize: 16 },
  content:          { padding: 16, paddingBottom: 40 },
  summaryCard:      { backgroundColor: '#fff', borderRadius: 12, padding: 16, borderTopWidth: 4, marginBottom: 12 },
  summaryType:      { fontSize: 22, fontWeight: '700', color: '#222' },
  summaryDate:      { fontSize: 13, color: GRAY, marginTop: 6 },
  section:          { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12 },
  sectionTitle:     { fontSize: 12, fontWeight: '600', color: '#aaa', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  infoRow:          { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  infoIcon:         { fontSize: 15, marginRight: 8 },
  infoTxt:          { fontSize: 15, color: '#333', flex: 1 },
  setRow:           { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderColor: '#f5f5f5' },
  setLabel:         { fontSize: 12, fontWeight: '600', color: '#aaa', width: 44 },
  setScoreWrap:     { flexDirection: 'row', alignItems: 'center', flex: 1 },
  setScoreBox:      { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f5f5f5', minWidth: 60 },
  setBoxW:          { backgroundColor: '#e8f5e9' },
  setBoxL:          { backgroundColor: '#ffebee' },
  setScoreBoxLabel: { fontSize: 10, color: GRAY, marginBottom: 2 },
  setScoreBoxVal:   { fontSize: 18, fontWeight: 'bold', color: '#444' },
  setValW:          { color: GREEN },
  setValL:          { color: RED },
  setVs:            { fontSize: 16, color: '#ddd', marginHorizontal: 8 },
  deuceTag:         { fontSize: 10, color: '#f9a825', marginBottom: 2 },
  setResultTxt:     { fontSize: 13, fontWeight: '700' },
  setResultW:       { color: GREEN },
  setResultL:       { color: RED },
  setResultN:       { color: '#ccc' },
  totalRow:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderColor: '#f0f0f0' },
  totalLabel:       { fontSize: 13, color: GRAY, fontWeight: '600' },
  totalScore:       { fontSize: 17, fontWeight: 'bold', color: '#333' },
  footer:           { padding: 16, backgroundColor: '#fff', borderTopWidth: 1, borderColor: '#eee' },
  editBtn:          { backgroundColor: GREEN, borderRadius: 10, padding: 14, alignItems: 'center' },
  editBtnTxt:       { color: '#fff', fontWeight: 'bold', fontSize: 16 },
});

// ── MainCalendar 스타일 ────────────────────────────────
const mc = StyleSheet.create({
  wrap:        { backgroundColor: '#fff', marginHorizontal: 16, marginTop: 12, marginBottom: 10, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6, borderRadius: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 3 },
  header:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  navBtn:      { padding: 4 },
  navTxt:      { fontSize: 18, color: GREEN, fontWeight: 'bold', lineHeight: 22 },
  monthTitle:  { fontSize: 13, fontWeight: 'bold', color: '#222' },
  row:         { flexDirection: 'row' },
  dayLabel:    { flex: 1, textAlign: 'center', fontSize: 9, fontWeight: '600', color: '#aaa', paddingVertical: 2 },
  cell:        { flex: 1, alignItems: 'center', paddingVertical: 3, borderRadius: 14 },
  todayCell:   { borderWidth: 1, borderColor: GREEN },
  rangeInner:  { backgroundColor: '#e8f5e9', borderRadius: 0 },
  rangeEndCell:{ backgroundColor: GREEN, borderRadius: 16 },
  cellTxt:     { fontSize: 12, color: '#333' },
  selectedCell:{ backgroundColor: GREEN, borderRadius: 16 },
  selectedTxt: { color: '#fff', fontWeight: 'bold' },
  sun:         { color: '#e53935' },
  sat:         { color: '#1565c0' },
  dot:         { width: 3, height: 3, borderRadius: 2, backgroundColor: GREEN, marginTop: 1 },
  dotSel:      { width: 3, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.8)', marginTop: 1 },
  dotRange:    { width: 3, height: 3, borderRadius: 2, backgroundColor: GREEN, marginTop: 1, opacity: 0.5 },
  dotEmpty:    { width: 3, height: 3, marginTop: 1 },

  // 필터 바
  filterBar:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#f0f0f0' },
  filterBtn:       { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16, borderWidth: 1, borderColor: '#ddd', backgroundColor: '#fff' },
  filterBtnActive: { backgroundColor: GREEN, borderColor: GREEN },
  filterBtnTxt:    { fontSize: 12, color: '#666' },
  filterBtnTxtActive: { color: '#fff', fontWeight: 'bold' },
  filterCount:     { fontSize: 12, color: '#aaa' },

  // 기간 조회
  rangeRow:            { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#f9f9f9', borderBottomWidth: 1, borderColor: '#f0f0f0' },
  rangeBtn:            { flex: 1, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: '#ddd' },
  rangeBtnStart:       { borderColor: GREEN },
  rangeBtnEnd:         { borderColor: '#ddd' },
  rangeBtnFilled:      { backgroundColor: '#f0faf0', borderColor: GREEN },
  rangeBtnDisabled:    { backgroundColor: '#f8f8f8', borderColor: '#eee' },
  rangeBtnLabel:       { fontSize: 10, color: '#aaa', marginBottom: 2, fontWeight: '600' },
  rangeBtnTxt:         { fontSize: 13, color: '#333', fontWeight: '600' },
  rangeBtnPlaceholder: { color: '#bbb', fontWeight: '400' },
  rangeSep:            { fontSize: 16, color: '#ccc' },
});

// ── 팝업 공통 스타일 ──────────────────────────────────
const popup = StyleSheet.create({
  overlay:  { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  sheet:    { backgroundColor: '#fff', borderRadius: 24, padding: 20, width: '100%', maxWidth: 380, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.15, shadowRadius: 20, elevation: 10 },
  handle:   { width: 36, height: 4, borderRadius: 2, backgroundColor: '#e0e0e0', alignSelf: 'center', marginBottom: 16 },
  header:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title:    { fontSize: 16, fontWeight: 'bold', color: '#222' },
  closeBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#f0f0f0', alignItems: 'center', justifyContent: 'center' },
  closeTxt: { fontSize: 12, color: '#888', fontWeight: 'bold' },
});

// ── CalendarPicker 스타일 ──────────────────────────────
const cal = StyleSheet.create({
  wrap:        { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#ddd', padding: 12 },
  header:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  navBtn:      { padding: 8 },
  navTxt:      { fontSize: 24, color: GREEN, fontWeight: 'bold', lineHeight: 28 },
  monthTitle:  { fontSize: 16, fontWeight: 'bold', color: '#333' },
  row:         { flexDirection: 'row' },
  dayLabel:    { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: '#888', paddingVertical: 6 },
  cell:        { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 20, margin: 1 },
  cellTxt:     { fontSize: 14, color: '#333' },
  selectedCell:{ backgroundColor: GREEN },
  anchorCell:  { backgroundColor: '#1b5e20' },
  rangeInner:  { backgroundColor: '#e8f5e9', borderRadius: 0 },
  selectedTxt: { color: '#fff', fontWeight: 'bold' },
  todayTxt:    { color: GREEN, fontWeight: 'bold' },
  disabledTxt: { color: '#ddd' },
  sun:         { color: '#e53935' },
  sat:         { color: '#1565c0' },
  anchorBanner:    { backgroundColor: '#e8f5e9', paddingHorizontal: 12, paddingVertical: 8, marginBottom: 4, borderRadius: 8 },
  anchorBannerTxt: { fontSize: 13, color: GREEN, fontWeight: '600' },
});
