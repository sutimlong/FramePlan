/** 註冊表單的國家與縣市選單。台灣列出全部縣市（台北市、高雄市排最前面），其他國家列主要城市。 */
export const OTHER = '其他'

export const REGIONS: ReadonlyArray<{ country: string; cities: readonly string[] }> = [
  {
    country: '台灣',
    cities: [
      '台北市', '高雄市', '新北市', '桃園市', '台中市', '台南市', '基隆市', '新竹市', '新竹縣', '苗栗縣',
      '彰化縣', '南投縣', '雲林縣', '嘉義市', '嘉義縣', '屏東縣', '宜蘭縣', '花蓮縣', '台東縣', '澎湖縣',
      '金門縣', '連江縣',
    ],
  },
  { country: '香港', cities: ['香港島', '九龍', '新界'] },
  { country: '澳門', cities: ['澳門半島', '氹仔', '路環'] },
  { country: '中國大陸', cities: ['北京', '上海', '廣州', '深圳', '廈門', '杭州', '成都'] },
  { country: '日本', cities: ['東京', '大阪', '京都', '福岡', '札幌', '沖繩'] },
  { country: '韓國', cities: ['首爾', '釜山', '濟州'] },
  { country: '新加坡', cities: ['新加坡'] },
  { country: '馬來西亞', cities: ['吉隆坡', '檳城', '新山'] },
  { country: '泰國', cities: ['曼谷', '清邁', '普吉'] },
  { country: '美國', cities: ['洛杉磯', '紐約', '舊金山', '西雅圖', '芝加哥'] },
  { country: '加拿大', cities: ['溫哥華', '多倫多', '蒙特婁'] },
  { country: '英國', cities: ['倫敦', '曼徹斯特', '愛丁堡'] },
  { country: '澳洲', cities: ['雪梨', '墨爾本', '布里斯本'] },
]

export const DEFAULT_COUNTRY = '台灣'
export const DEFAULT_CITY = '台北市'

export const citiesOf = (country: string): readonly string[] =>
  REGIONS.find((r) => r.country === country)?.cities ?? []

/** 註冊時存在帳號 user_metadata 的個人資料 */
export interface UserProfile {
  full_name: string
  phone: string
  country: string
  city: string
}

/** 電話：允許 +、空白、-、括號，數字 8～15 碼 */
export function isValidPhone(phone: string): boolean {
  if (!/^[+\d\s\-()]+$/.test(phone)) return false
  const digits = phone.replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15
}
