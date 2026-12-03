/**
 * 간략 지도 투영. 위도·경도를 사각형 안의 비율(%)로 바꾼다.
 * 경도 방향은 위도 36°의 코사인으로 줄여 남북으로 늘어나 보이지 않게 한다.
 */
const BOUNDS = { lngMin: 125.9, lngMax: 129.8, latMin: 33.0, latMax: 38.7 };
const KX = Math.cos((36 * Math.PI) / 180);

export const MAP_WIDTH = (BOUNDS.lngMax - BOUNDS.lngMin) * KX;
export const MAP_HEIGHT = BOUNDS.latMax - BOUNDS.latMin;

type LngLat = readonly [lng: number, lat: number];

function project([lng, lat]: LngLat): [number, number] {
  return [(lng - BOUNDS.lngMin) * KX, BOUNDS.latMax - lat];
}

/** 지도 안 위치(%) */
export function toMapPercent(latitude: number, longitude: number) {
  const [x, y] = project([longitude, latitude]);
  return { left: (x / MAP_WIDTH) * 100, top: (y / MAP_HEIGHT) * 100 };
}

/** 남한 본토와 제주의 간략 윤곽(개략 위치 표시용) */
const MAINLAND: LngLat[] = [
  [126.6, 37.75],
  [127.0, 38.0],
  [127.5, 38.3],
  [128.1, 38.3],
  [128.35, 38.6],
  [128.6, 38.1],
  [128.95, 37.7],
  [129.1, 37.4],
  [129.35, 37.0],
  [129.45, 36.5],
  [129.4, 36.1],
  [129.57, 36.05],
  [129.45, 35.5],
  [129.25, 35.3],
  [129.05, 35.08],
  [128.6, 35.0],
  [128.4, 34.85],
  [128.0, 34.9],
  [127.7, 34.75],
  [127.4, 34.6],
  [127.1, 34.55],
  [126.75, 34.35],
  [126.5, 34.3],
  [126.3, 34.45],
  [126.35, 34.8],
  [126.25, 35.1],
  [126.45, 35.5],
  [126.65, 35.85],
  [126.55, 36.1],
  [126.45, 36.5],
  [126.2, 36.75],
  [126.5, 36.95],
  [126.85, 37.0],
  [126.65, 37.35],
  [126.55, 37.6],
];

const JEJU: LngLat[] = [
  [126.15, 33.3],
  [126.3, 33.45],
  [126.55, 33.52],
  [126.85, 33.5],
  [126.95, 33.4],
  [126.75, 33.25],
  [126.45, 33.2],
  [126.2, 33.22],
];

const toPath = (points: LngLat[]) =>
  points
    .map((p, i) => {
      const [x, y] = project(p);
      return `${i === 0 ? "M" : "L"}${x.toFixed(3)} ${y.toFixed(3)}`;
    })
    .join("") + "Z";

export const KOREA_OUTLINE_PATH = toPath(MAINLAND) + toPath(JEJU);
