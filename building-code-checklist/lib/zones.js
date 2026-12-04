// 용도지역별 건폐율·용적률 (국토의 계획 및 이용에 관한 법률 시행령 제84조, 제85조)
// 와 용도지역별 건축할 수 있는 건축물 별표 번호 (같은 시행령 제71조, 별표 2~22).
// 값은 AI가 정리한 것으로, 실행 시 법령 API 원문과 자동 대조한다(checkExpect).
// [bcr: 건폐율 상한 %, far: [용적률 하한, 상한] %, table: 시행령 별표 번호]
export const ZONES = {
  제1종전용주거지역: { bcr: 50, far: [50, 100], table: 2, group: '주거', exclusiveOrGeneralRes: true },
  제2종전용주거지역: { bcr: 50, far: [50, 150], table: 3, group: '주거', exclusiveOrGeneralRes: true },
  제1종일반주거지역: { bcr: 60, far: [100, 200], table: 4, group: '주거', exclusiveOrGeneralRes: true, generalRes: true },
  제2종일반주거지역: { bcr: 60, far: [100, 250], table: 5, group: '주거', exclusiveOrGeneralRes: true, generalRes: true },
  제3종일반주거지역: { bcr: 50, far: [100, 300], table: 6, group: '주거', exclusiveOrGeneralRes: true, generalRes: true },
  준주거지역: { bcr: 70, far: [200, 500], table: 7, group: '주거' },
  중심상업지역: { bcr: 90, far: [200, 1500], table: 8, group: '상업' },
  일반상업지역: { bcr: 80, far: [200, 1300], table: 9, group: '상업' },
  근린상업지역: { bcr: 70, far: [200, 900], table: 10, group: '상업' },
  유통상업지역: { bcr: 80, far: [200, 1100], table: 11, group: '상업' },
  전용공업지역: { bcr: 70, far: [150, 300], table: 12, group: '공업' },
  일반공업지역: { bcr: 70, far: [150, 350], table: 13, group: '공업' },
  준공업지역: { bcr: 70, far: [150, 400], table: 14, group: '공업' },
  보전녹지지역: { bcr: 20, far: [50, 80], table: 15, group: '녹지' },
  생산녹지지역: { bcr: 20, far: [50, 100], table: 16, group: '녹지' },
  자연녹지지역: { bcr: 20, far: [50, 100], table: 17, group: '녹지' },
  보전관리지역: { bcr: 20, far: [50, 80], table: 18, group: '관리' },
  생산관리지역: { bcr: 20, far: [50, 80], table: 19, group: '관리' },
  계획관리지역: { bcr: 40, far: [50, 100], table: 20, group: '관리' },
  농림지역: { bcr: 20, far: [50, 80], table: 21, group: '농림' },
  자연환경보전지역: { bcr: 20, far: [50, 80], table: 22, group: '자연환경보전' },
};
