/** 발전량 막대 하나 */
export type ChartBar = {
  key: string;
  /** 가로축 이름: "07시", "14", "5월" */
  label: string;
  /** 값이 없으면(아직 오지 않음, 설치 전) null */
  kwh: number | null;
  /** 진행 중인 구간은 점선 막대 */
  inProgress: boolean;
  /** 막대 위 글자. 빈 문자열이면 표시하지 않는다. */
  valueLabel: string;
};
