export interface WishItem {
  id: string;
  name: string;
  message: string;
  createdAt: number;
  avatarColor: string;
}

export interface TimelineItem {
  time: string;
  title: string;
}

export interface BankAccount {
  role: string;
  owner: string;
  bankName: string;
  accountNumber: string;
  branch: string;
}

export const WEDDING_DATA = {
  groom: {
    shortName: 'Quang Trung',
    fullName: 'Nguyễn Quang Trung',
    position: 'Chú rể',
    parentsLabel: 'Ông bà',
    father: 'Nguyễn Quang Tảo',
    mother: 'Nguyễn Thị Duyên',
    address: 'Số nhà 29 - Tổ 7 - Phường Phủ Lý - Ninh Bình',
  },
  bride: {
    shortName: 'Thu Hằng',
    fullName: 'Hoàng Thu Hằng',
    position: 'Cô dâu',
    parentsLabel: 'Ông bà',
    father: 'Hoàng Đình Thụ',
    mother: 'Hoàng Thị Yên',
    address: 'Nghĩa Hảo - Phú Nghĩa - Chương Mỹ - Hà Nội',
  },
  ceremony: {
    heading: 'LỄ THÀNH HÔN ĐƯỢC TỔ CHỨC VÀO LÚC',
    dayOfWeek: 'CHỦ NHẬT',
    day: '20',
    month: 'THÁNG 12',
    lunarDate: '(Tức ngày 12 tháng 11 năm Bính Ngọ)',
    venueTitle: 'TẠI TƯ GIA NAM',
    venueAddress: 'Số nhà 29 - Tổ 7 - Phường Phủ Lý - Ninh Bình',
    mapUrl: 'https://maps.google.com/?q=So+nha+29+To+7+Phu+Ly+Ninh+Binh',
  },
  reception: {
    heading: 'TIỆC CHÚC MỪNG ĐƯỢC TỔ CHỨC VÀO LÚC',
    time: '11h00',
    dayOfWeek: 'THỨ BẢY',
    day: '19',
    month: 'THÁNG 12',
    lunarDate: '(Tức ngày 11 tháng 11 năm Bính Ngọ)',
    venueTitle: 'TẠI FOREVER PLAZA',
    venueAddress: '188 Bạch Đằng, Quận Hải Châu, Thành phố Đà Nẵng',
    mapUrl: 'https://maps.google.com/?q=Bach+Dang,+Hai+Chau,+Da+Nang',
    mapEmbedUrl:
      'https://www.google.com/maps?q=Hai+Chau,+Da+Nang,+Vietnam&output=embed',
  },
  photos: {
    hero: '/images/hero.jpg',
    triptychLeft: '/images/triptych-left.jpg',
    triptychCenter: '/images/triptych-center.jpg',
    triptychRight: '/images/triptych-right.jpg',
    album: [
      { id: 'a1', src: '/images/album-1.jpg', alt: 'Khoảnh khắc trao nhẫn' },
      { id: 'a2', src: '/images/triptych-left.jpg', alt: 'Ánh nhìn dịu dàng' },
      { id: 'a3', src: '/images/triptych-center.jpg', alt: 'Chung bước khu vườn' },
      { id: 'a4', src: '/images/triptych-right.jpg', alt: 'Nụ cười hạnh phúc' },
      { id: 'a5', src: '/images/album-2.jpg', alt: 'Chân dung cô dâu' },
      { id: 'a6', src: '/images/hero.jpg', alt: 'Quang Trung & Thu Hằng' },
    ],
  },
  timeline: [
    { time: '08:00', title: 'Đón khách' },
    { time: '08:30', title: 'Lễ vu quy' },
    { time: '09:30', title: 'Nghi thức thành hôn' },
    { time: '11:00', title: 'Tiệc mừng' },
  ] as TimelineItem[],
  calendar: {
    monthScript: 'Tháng 12',
    monthSubtitle: 'THÁNG CỦA YÊU THƯƠNG',
    year: 2026,
    monthIndex: 11, // December (0-indexed: 0=Jan..11=Dec)
    highlightDay: 20,
    highlightDays: [19, 20],
  },
  bankAccounts: [
    {
      role: 'Mừng cưới Chú Rể',
      owner: 'NGUYỄN QUANG TRUNG',
      bankName: 'Vietcombank',
      accountNumber: '0041000289888',
      branch: 'CN Đà Nẵng',
    },
    {
      role: 'Mừng cưới Cô Dâu',
      owner: 'HOÀNG THU HẰNG',
      bankName: 'Techcombank',
      accountNumber: '19036888920012',
      branch: 'CN Huế',
    },
  ] as BankAccount[],
  dressCode: [
    { name: 'Xanh Rừng Sâu', hex: '#08230C', border: '#08230C' },
    { name: 'Kem Ấm', hex: '#F5E9D6', border: '#D5C3AA' },
    { name: 'Trắng Tinh Khôi', hex: '#FFFFFF', border: '#D5C3AA' },
  ],
  sections: [
    { id: 'home', label: 'Home' },
    { id: 'couple', label: 'Couple' },
    { id: 'schedule', label: 'Schedule' },
    { id: 'album', label: 'Album' },
    { id: 'calendar', label: 'Calendar' },
  ],
  quickWishes: [
    'Chúc mừng hạnh phúc hai bạn! Chúc trăm năm tình viên mãn, bạc đầu nghĩa phu thê.',
    'Chúc Quang Trung & Thu Hằng luôn nắm tay nhau thật chặt và mãi bình yên bên nhau nhé!',
    'Happy Wedding! Chúc cô dâu chú rể sớm đón thiên thần nhỏ và luôn ngập tràn tiếng cười.',
    'Thật đẹp đôi! Chúc hai bạn có một hành trình hôn nhân ngọt ngào và trọn vẹn yêu thương.',
  ],
  initialWishes: [
    {
      id: 'w1',
      name: 'Minh Anh',
      message: 'Chúc mừng hạnh phúc hai bạn! Trăm năm tình viên mãn, bạc đầu nghĩa phu thê nhé 💐',
      createdAt: Date.now() - 1000 * 60 * 60 * 3,
      avatarColor: '#DCE8DF',
    },
    {
      id: 'w2',
      name: 'Quốc Bảo',
      message: 'Chúc Trung và Hằng mãi giữ trọn ngọn lửa yêu thương như ngày đầu tiên!',
      createdAt: Date.now() - 1000 * 60 * 60 * 7,
      avatarColor: '#F3DFD6',
    },
    {
      id: 'w3',
      name: 'Thu Hà',
      message: 'Thiệp đẹp quá trời luôn! Hẹn gặp hai bạn trong ngày vui trọng đại nhé ❤️',
      createdAt: Date.now() - 1000 * 60 * 60 * 14,
      avatarColor: '#E8E2D0',
    },
    {
      id: 'w4',
      name: 'Hoàng Nam',
      message: 'Chúc đôi bạn trẻ trăm năm hạnh phúc, vạn sự bình an và thật nhiều niềm vui!',
      createdAt: Date.now() - 1000 * 60 * 60 * 24,
      avatarColor: '#D9E4EC',
    },
  ] as WishItem[],
};
