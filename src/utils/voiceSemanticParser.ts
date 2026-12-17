import { Category, TransactionType } from '../types';
import {
  VoiceCategoryCandidate,
  VoiceConfidenceLevel,
  VoiceDraftItem,
  VoiceFuzzyFlag,
  VoiceParseContext,
  VoiceParseResult,
} from '../types/voice';
import { cleanTags } from './advanced';
import { localDateString } from './calendar';
import { maskTextSpans, parseVoiceDate, TextSpan } from './voiceDate';
import { parseVoiceAmount } from './voiceNumber';

const MAX_REMARK_LENGTH = 120;
const MAX_CANDIDATES = 4;

let draftSequence = 0;

function nextDraftId(): string {
  draftSequence += 1;
  return `voice_local_${Date.now().toString(36)}_${draftSequence}`;
}

interface LexiconRule {
  categoryId: string;
  categoryName: string;
  type: TransactionType;
  strong: string[];
  medium: string[];
  weak?: string[];
}

const SEMANTIC_LEXICON: LexiconRule[] = [
  // ======================== EXPENSE (30 default categories) ========================
  {
    categoryId: 'exp_food',
    categoryName: '餐饮',
    type: 'expense',
    strong: [
      '早饭', '早餐', '午饭', '午餐', '中饭', '晚饭', '晚餐', '夜宵', '宵夜', '外卖', '美团外卖', '饿了么',
      '煎饼果子', '煎饼', '包子', '豆浆', '油条', '米粉', '米线', '螺蛳粉', '拉面', '兰州拉面', '牛肉面',
      '麻辣烫', '火锅', '海底捞', '烧烤', '烤肉', '串串', '冒菜', '轻食', '盖浇饭', '黄焖鸡', '沙县', '食堂',
      '麦当劳', '肯德基', 'KFC', '汉堡王', '必胜客', '萨莉亚', '西贝', '太二', '聚餐', '干饭', '吃顿饭', '吃饭',
      '点菜', '炒菜', '川菜', '粤菜', '日料', '寿司', '韩餐', '披萨', '意面', '饺子', '馄饨', '粥', '盒饭', '快餐',
      '买菜', '菜市场', '生鲜', '猪肉', '牛肉', '鸡肉', '排骨', '鸡蛋', '蔬菜', '青菜', '大米', '食用油', '调料', '盒马', '叮咚买菜', '朴朴',
    ],
    medium: ['吃', '饭', '餐', '面', '粉', '肉', '菜', '汤', '锅', '鱼', '虾', '食堂', '餐厅', '饭店', '小龙虾', '自助餐'],
    weak: ['饿', '饱'],
  },
  {
    categoryId: 'exp_snacks',
    categoryName: '零食',
    type: 'expense',
    strong: [
      '奶茶', '喜茶', '霸王茶姬', '蜜雪冰城', '茶百道', '一点点', '古茗', '沪上阿姨', '书亦', '奈雪', '瑞幸', '星巴克', '库迪', '咖啡', '拿铁', '美式',
      '冰淇淋', '雪糕', '甜品', '蛋糕', '面包', '吐司', '蛋挞', '泡芙', '曲奇', '饼干', '薯片', '坚果', '瓜子', '辣条', '巧克力', '糖果', '果冻',
      '零食', '小零食', '水果', '苹果', '香蕉', '草莓', '西瓜', '葡萄', '橘子', '橙子', '车厘子', '榴莲', '芒果', '蓝莓', '饮料', '可乐', '雪碧', '汽水', '果汁', '矿泉水', '酸奶', '牛奶',
    ],
    medium: ['喝杯', '点杯', '下午茶', '甜点', '果茶', '卤味', '鸭脖', '周黑鸭', '绝味', '良品铺子', '三只松鼠'],
  },
  {
    categoryId: 'exp_transport',
    categoryName: '交通',
    type: 'expense',
    strong: [
      '打车', '打的', '滴滴', '高德打车', '花小猪', '曹操出行', 'T3出行', '享道', '网约车', '出租车', '顺风车',
      '地铁', '公交', '公交车', '轻轨', '有轨电车', '高铁', '动车', '火车票', '火车', '12306', '城际', '大巴', '长途车', '客车',
      '共享单车', '哈啰', '青桔', '美团单车', '摩拜', '骑车', '电瓶车充电', '渡轮', '轮渡', '船票', '交通卡', '乘车码',
    ],
    medium: ['车费', '路费', '通勤', '坐车', '乘车', '出行'],
  },
  {
    categoryId: 'exp_car',
    categoryName: '汽车',
    type: 'expense',
    strong: [
      '加油', '加满油', '油费', '汽油', '中石化', '中石油', '壳牌', '充电桩', '特来电', '星星充电', '超充', '电车充电',
      '停车费', '停车', '车位费', '地库', '过路费', '高速费', 'ETC', '洗车', '精洗', '汽车保养', '保养', '换机油', '车险', '交强险', '商业险', '年检', '违章', '罚单', '贴膜', '行车记录仪',
    ],
    medium: ['汽车', '开车', '车子', '4S店', '轮胎', '玻璃水'],
  },
  {
    categoryId: 'exp_housing',
    categoryName: '住房',
    type: 'expense',
    strong: [
      '房租', '交房租', '租金', '租房', '合租', '水费', '电费', '水电费', '水电煤', '燃气费', '煤气费', '天然气',
      '物业费', '管理费', '取暖费', '暖气费', '供暖费', '房贷', '按揭', '中介费', '押金', '垃圾费',
    ],
    medium: ['住房', '租屋', '交电费', '交水费', '充燃气'],
  },
  {
    categoryId: 'exp_telecom',
    categoryName: '通讯',
    type: 'expense',
    strong: [
      '话费', '充话费', '手机费', '流量', '流量包', '宽带', '宽带费', '网费', '中国移动', '中国联通', '中国电信', '手机卡', '电话费', '月租',
    ],
    medium: ['通讯', '充值话费', '漫游'],
  },
  {
    categoryId: 'exp_daily',
    categoryName: '日用',
    type: 'expense',
    strong: [
      '纸巾', '抽纸', '卫生纸', '卷纸', '湿巾', '洗发水', '护发素', '沐浴露', '洗面奶', '牙膏', '牙刷', '漱口水',
      '洗衣液', '洗衣凝珠', '柔顺剂', '肥皂', '洗手液', '洗洁精', '垃圾袋', '保鲜膜', '保鲜袋', '卫生巾', '棉签', '日用品', '生活用品', '剃须刀', '电池', '拖把', '扫把',
    ],
    medium: ['日用', '百货', '屈臣氏', '名创优品', '便利店'],
  },
  {
    categoryId: 'exp_shopping',
    categoryName: '购物',
    type: 'expense',
    strong: [
      '淘宝', '天猫', '京东', '拼多多', '唯品会', '得物', '抖音商城', '网购', '逛街', '商场', '超市', '山姆', 'Costco', '开市客', '沃尔玛', '永辉', '大润发', '胖东来', '奥莱',
    ],
    medium: ['购物', '采购', '买东西', '下单', '剁手', '百货'],
  },
  {
    categoryId: 'exp_clothes',
    categoryName: '服饰',
    type: 'expense',
    strong: [
      '衣服', '上衣', '外套', '羽绒服', '冲锋衣', '卫衣', 'T恤', '衬衫', '毛衣', '针织衫', '夹克', '大衣', '西装',
      '裤子', '牛仔裤', '运动裤', '裙子', '连衣裙', '内衣', '内裤', '袜子', '睡衣', '家居服',
      '鞋子', '运动鞋', '皮鞋', '拖鞋', '凉鞋', '靴子', '帽子', '围巾', '手套', '腰带', '皮带', '包包', '背包', '双肩包',
      '优衣库', 'ZARA', 'HM', '耐克', '阿迪达斯', '安踏', '李宁', '始祖鸟', '迪卡侬衣服', '干洗', '改裤脚',
    ],
    medium: ['服饰', '穿搭', '服装', '鞋', '包'],
  },
  {
    categoryId: 'exp_medical',
    categoryName: '医疗',
    type: 'expense',
    strong: [
      '看病', '挂号', '挂号费', '医院', '门诊', '急诊', '住院', '买药', '药店', '大药房', '感冒药', '退烧药', '消炎药', '止痛药', '创可贴', '维生素', '保健品',
      '体检', '抽血', '化验', '拍片', 'B超', 'CT', '牙科', '看牙', '洗牙', '补牙', '拔牙', '正畸', '打针', '输液', '疫苗', '配眼镜', '隐形眼镜', '医保', '医疗险', '挂水',
    ],
    medium: ['医疗', '医药', '药费', '诊所', '中医', '理疗', '推拿'],
  },
  {
    categoryId: 'exp_pets',
    categoryName: '宠物',
    type: 'expense',
    strong: [
      '猫粮', '狗粮', '猫砂', '猫罐头', '狗罐头', '猫条', '冻干', '宠物医院', '宠物店', '给猫洗澡', '给狗洗澡', '宠物美容', '驱虫', '体内驱虫', '体外驱虫', '绝育', '猫砂盆', '猫抓板', '牵引绳', '宠物玩具', '寄养', '猫薄荷', '宠物零食',
    ],
    medium: ['宠物', '猫咪', '狗狗', '小猫', '小狗', '猫', '狗', '喵星人', '汪星人'],
  },
  {
    categoryId: 'exp_fun',
    categoryName: '娱乐',
    type: 'expense',
    strong: [
      '电影', '电影票', '看电影', '影院', 'KTV', '唱歌', '剧本杀', '密室', '密室逃脱', '桌游', '网吧', '网咖', '游乐园', '迪士尼', '环球影城', '足浴', '按摩', '洗浴中心', '温泉',
      '游戏充值', '充游戏', '买皮肤', '抽卡', '氪金', 'Steam', 'Switch', 'PS5', '王者荣耀', '原神', '英雄联盟',
      '演唱会', '音乐节', '话剧', '脱口秀', '漫展', '展览', '门票', '爱奇艺', '腾讯视频', '优酷', 'B站大会员', '网易云', 'QQ音乐', '视频会员', '音乐会员', '麻将', '台球', '抓娃娃',
    ],
    medium: ['娱乐', '游玩', '玩', '会员', 'VIP', '游戏', '看展'],
  },
  {
    categoryId: 'exp_digital',
    categoryName: '数码',
    type: 'expense',
    strong: [
      '手机', 'iPhone', '华为手机', '小米手机', '电脑', '笔记本电脑', 'MacBook', '平板', 'iPad', '显示器', '耳机', 'AirPods', '蓝牙耳机', '音箱',
      '充电器', '充电宝', '数据线', '键盘', '机械键盘', '鼠标', '路由器', '硬盘', '固态硬盘', 'U盘', '内存条', '显卡', '相机', '镜头', '无人机', '智能手表', '手环', '手机壳', '钢化膜', '贴膜', 'AppleCare',
    ],
    medium: ['数码', '电子产品', '配件', '外设'],
  },
  {
    categoryId: 'exp_repay',
    categoryName: '还款',
    type: 'expense',
    strong: [
      '还信用卡', '信用卡还款', '还花呗', '还白条', '还借呗', '还微粒贷', '还贷款', '还车贷', '还房贷', '分期还款', '还钱', '归还借款', '还账',
    ],
    medium: ['还款', '信用卡', '花呗', '白条', '借呗'],
  },
  {
    categoryId: 'exp_study',
    categoryName: '学习',
    type: 'expense',
    strong: [
      '学费', '培训费', '培训班', '辅导班', '网课', '课程', '报名费', '考试费', '四六级', '雅思', '托福', '考研', '考公', '考证', '驾校', '学车', '补课', '私教课学习', '文具', '笔记本', '钢笔', '中性笔', '资料费', '极客时间', '得到',
    ],
    medium: ['学习', '教育', '上课', '刷题', '教材'],
  },
  {
    categoryId: 'exp_sports',
    categoryName: '运动',
    type: 'expense',
    strong: [
      '健身房', '健身卡', '私教', '羽毛球', '羽毛球拍', '羽毛球场地', '篮球', '足球', '网球', '乒乓球', '游泳', '泳池', '瑜伽', '普拉提', '跑步', '马拉松', '爬山', '徒步', '露营', '滑雪', '滑板', '骑行', '哑铃', '瑜伽垫', '蛋白粉', '运动装备',
    ],
    medium: ['运动', '健身', '锻炼', '球馆', '场地费', '迪卡侬'],
  },
  {
    categoryId: 'exp_beauty',
    categoryName: '美容',
    type: 'expense',
    strong: [
      '理发', '剪头发', '剪头', '洗剪吹', '烫发', '染发', '美发', '美甲', '美睫', '纹眉', '美容院', '做脸', '皮肤管理', 'SPA', '医美', '脱毛',
      '护肤品', '面膜', '防晒霜', '防晒', '水乳', '面霜', '精华', '眼霜', '卸妆水', '化妆品', '口红', '粉底', '气垫', '眉笔', '眼影', '香水', '丝芙兰',
    ],
    medium: ['美容', '美妆', '护肤', '化妆', '头发'],
  },
  {
    categoryId: 'exp_travel',
    categoryName: '旅行',
    type: 'expense',
    strong: [
      '机票', '飞机票', '订机票', '酒店', '宾馆', '民宿', '青旅', '住宿', '开房', '景点门票', '景区', '旅游', '旅行', '度假', '跟团游', '自由行', '签证', '护照', '携程', '去哪儿', '飞猪', '同程', '爱彼迎', '行李箱',
    ],
    medium: ['出游', '自驾游', '出差住宿', '订房'],
  },
  {
    categoryId: 'exp_home',
    categoryName: '居家',
    type: 'expense',
    strong: [
      '家具', '宜家', '沙发', '床垫', '床上用品', '四件套', '被子', '枕头', '窗帘', '台灯', '落地灯', '收纳盒', '收纳箱', '衣架',
      '锅', '平底锅', '电饭煲', '空气炸锅', '微波炉', '烧水壶', '碗筷', '杯子', '保温杯', '厨具', '餐具', '家电', '吸尘器', '扫地机', '加湿器', '空气净化器', '绿植', '盆栽', '家政', '保洁', '阿姨打扫',
    ],
    medium: ['居家', '家居', '家装', '五金', '灯具'],
  },
  {
    categoryId: 'exp_elders',
    categoryName: '长辈',
    type: 'expense',
    strong: [
      '给爸妈', '给父母', '给爸爸', '给妈妈', '给老爸', '给老妈', '孝敬父母', '孝敬爸妈', '给爷爷', '给奶奶', '给外公', '给外婆', '给公婆', '给岳父', '给岳母', '家用给家里', '寄回家', '养老',
    ],
    medium: ['长辈', '爸妈', '父母', '老人', '家里人'],
  },
  {
    categoryId: 'exp_social',
    categoryName: '社交',
    type: 'expense',
    strong: [
      '请客', '请吃饭', '请朋友', '请同事', '请客户', '应酬', '酒局', '饭局', '聚会', '同学聚会', '部门团建', '团建', '相亲', '约会', '联谊',
    ],
    medium: ['社交', '人情', '请喝'],
  },
  {
    categoryId: 'exp_drinks',
    categoryName: '烟酒',
    type: 'expense',
    strong: [
      '买烟', '抽烟', '香烟', '中华', '玉溪', '利群', '芙蓉王', '黄鹤楼', '电子烟', '烟弹', '打火机',
      '买酒', '喝酒', '啤酒', '精酿', '白酒', '红酒', '葡萄酒', '洋酒', '威士忌', '茅台', '五粮液', '清酒', '酒吧', '微醺', '鸡尾酒',
    ],
    medium: ['烟酒', '烟', '酒'],
  },
  {
    categoryId: 'exp_books',
    categoryName: '书籍',
    type: 'expense',
    strong: [
      '买书', '书籍', '书店', '新华书店', '当当', '电子书', 'Kindle', '微信读书', '杂志', '漫画', '绘本', '小说', '工具书', '专业书', '参考书',
    ],
    medium: ['看书', '书', '读物'],
  },
  {
    categoryId: 'exp_gift_money',
    categoryName: '礼金',
    type: 'expense',
    strong: [
      '随份子', '份子钱', '婚礼红包', '结婚红包', '满月酒', '百日宴', '乔迁红包', '压岁钱', '发红包', '给红包', '发了个红包', '包红包', '丧礼', '白事', '帛金',
    ],
    medium: ['礼金', '红包', '份子'],
  },
  {
    categoryId: 'exp_presents',
    categoryName: '礼物',
    type: 'expense',
    strong: [
      '买礼物', '送礼物', '生日礼物', '纪念日礼物', '情人节礼物', '圣诞礼物', '新年礼物', '伴手礼', '送女友', '送男友', '送老婆', '送老公', '鲜花', '花束', '玫瑰花', '买花', '首饰', '项链', '手链', '戒指',
    ],
    medium: ['礼物', '礼品', '送礼', '惊喜'],
  },
  {
    categoryId: 'exp_office',
    categoryName: '办公',
    type: 'expense',
    strong: [
      '打印', '复印', '装订', '扫描', '办公用品', 'A4纸', '墨盒', '硒鼓', '文件夹', '订书机', '工位', '软件订阅', '云盘', '百度网盘', 'iCloud', 'ChatGPT', 'Cursor', 'Claude', 'Copilot', 'Notion', '域名', '服务器', 'WPS会员', 'Office',
    ],
    medium: ['办公', '工作用品', '出差办公', '订阅'],
  },
  {
    categoryId: 'exp_repairs',
    categoryName: '维修',
    type: 'expense',
    strong: [
      '修手机', '换屏幕', '换电池', '修电脑', '修空调', '修洗衣机', '修冰箱', '修热水器', '家电维修', '修水管', '换水龙头', '换锁', '开锁', '配钥匙', '疏通下水道', '通马桶', '补胎', '修车', '修鞋', '修拉链', '修手表',
    ],
    medium: ['维修', '修理', '师傅上门', '更换配件'],
  },
  {
    categoryId: 'exp_donate',
    categoryName: '捐赠',
    type: 'expense',
    strong: ['捐款', '捐赠', '公益', '水滴筹', '轻松筹', '红十字', '慈善', '募捐', '献爱心', '助学', '流浪动物救助'],
    medium: ['捐', '爱心'],
  },
  {
    categoryId: 'exp_lottery',
    categoryName: '彩票',
    type: 'expense',
    strong: ['买彩票', '彩票', '双色球', '大乐透', '刮刮乐', '福彩', '体彩', '竞彩', '足彩', '七星彩', '快乐8'],
    medium: ['刮奖', '彩站'],
  },
  {
    categoryId: 'exp_express',
    categoryName: '快递',
    type: 'expense',
    strong: [
      '寄快递', '发快递', '快递费', '邮费', '运费', '顺丰', '中通', '圆通', '韵达', '申通', '极兔', '邮政', 'EMS', '京东快递', '菜鸟裹裹', '丰巢', '超时费', '闪送', '达达', '同城急送', '跑腿费', '跑腿', '寄包裹',
    ],
    medium: ['快递', '寄件', '包裹', '物流'],
  },

  // ======================== INCOME (7 default categories) ========================
  {
    categoryId: 'inc_salary',
    categoryName: '工资',
    type: 'income',
    strong: ['发工资', '工资', '月薪', '薪水', '薪资', '底薪', '发薪', '薪水到账', '工资到账', '实习工资'],
    medium: ['发钱', '薪酬'],
  },
  {
    categoryId: 'inc_part_time',
    categoryName: '兼职',
    type: 'income',
    strong: ['兼职', '外快', '副业', '私单', '接单', '稿费', '设计费', '咨询费', '讲课费', '家教', '代驾', '跑腿收入', '外卖兼职', '自媒体收入', '广告分成', '带货佣金', '返佣'],
    medium: ['赚外快', '打零工', '劳务费'],
  },
  {
    categoryId: 'inc_invest',
    categoryName: '理财',
    type: 'income',
    strong: ['理财', '理财收益', '利息', '存款利息', '余额宝', '基金收益', '基金赚了', '股票赚了', '炒股赚了', '分红', '股息', '国债逆回购', '定存利息', '投资收益', '收益到账'],
    medium: ['收益', '盈利', '回本赚'],
  },
  {
    categoryId: 'inc_bonus',
    categoryName: '奖金',
    type: 'income',
    strong: ['奖金', '年终奖', '绩效', '绩效奖', '提成', '项目奖', '全勤奖', '季度奖', '分红奖金', '补贴', '餐补', '房补', '交通补贴', '高温补贴', '津贴', '过节费'],
    medium: ['奖励', '发奖'],
  },
  {
    categoryId: 'inc_reimburse',
    categoryName: '报销',
    type: 'income',
    strong: ['报销', '报销到账', '差旅报销', '费用报销', '交通报销', '餐费报销', '医保报销', '公费报销', '公司报销', '打车报销'],
    medium: ['退回垫付', '回款'],
  },
  {
    categoryId: 'inc_gift',
    categoryName: '礼金',
    type: 'income',
    strong: ['收红包', '收到红包', '抢红包', '收礼金', '收到礼金', '压岁钱', '份子钱', '转账红包', '生日红包', '过年红包', '家人给钱', '爸妈给钱', '生活费'],
    medium: ['礼金', '红包'],
  },
  {
    categoryId: 'inc_other',
    categoryName: '其它',
    type: 'income',
    strong: ['退款', '退税', '个税退税', '退费', '押金退回', '闲鱼', '闲鱼卖出', '转卖', '二手卖出', '卖闲置', '中奖', '别人还钱', '还我钱', '还给我', '欠款收回', '返现', '补贴退回', '拆迁', '赔付', '理赔'],
    medium: ['其他收入', '其它', '杂项收入', '进账', '入账', '收到转账'],
  },
];

interface ContextualBoost {
  type: TransactionType;
  when: RegExp;
  boostId: string;
  boostName: string;
  boost: number;
  penalizeIds?: string[];
  penalize?: number;
  reason: string;
}

const CONTEXTUAL_BOOSTS: ContextualBoost[] = [
  {
    type: 'expense',
    when: /(?:猫|狗|宠物|主子)[^，。；]{0,6}(?:零食|粮|罐头|砂|玩具|医院|看病|体检|洗澡|驱虫|绝育)/,
    boostId: 'exp_pets',
    boostName: '宠物',
    boost: 80,
    penalizeIds: ['exp_snacks', 'exp_food', 'exp_medical', 'exp_beauty'],
    penalize: 45,
    reason: '语义识别：宠物消费',
  },
  {
    type: 'expense',
    when: /(?:给|替)(?:爸妈|父母|爸爸|妈妈|老爸|老妈|爷爷|奶奶|外公|外婆|长辈)/,
    boostId: 'exp_elders',
    boostName: '长辈',
    boost: 56,
    reason: '语义识别：长辈支出',
  },
  {
    type: 'expense',
    when: /(?:随份子|份子钱|婚礼红包|结婚红包|满月酒|压岁钱|发红包|包红包)/,
    boostId: 'exp_gift_money',
    boostName: '礼金',
    boost: 70,
    penalizeIds: ['exp_social', 'exp_presents'],
    penalize: 20,
    reason: '语义识别：礼金红包',
  },
  {
    type: 'expense',
    when: /(?:买礼物|送礼物|生日礼物|纪念日礼物|情人节礼物|鲜花|花束)/,
    boostId: 'exp_presents',
    boostName: '礼物',
    boost: 62,
    reason: '语义识别：礼物赠送',
  },
  {
    type: 'expense',
    when: /(?:加油|油费|92号|95号|98号|充电桩|停车费|车位费|过路费|高速费|ETC|洗车|车险|保养)/,
    boostId: 'exp_car',
    boostName: '汽车',
    boost: 68,
    penalizeIds: ['exp_transport'],
    penalize: 25,
    reason: '语义识别：养车用车',
  },
  {
    type: 'expense',
    when: /(?:修手机|修电脑|修空调|修洗衣机|修冰箱|家电维修|修水管|换锁|开锁|疏通下水道|补胎|修车)/,
    boostId: 'exp_repairs',
    boostName: '维修',
    boost: 72,
    penalizeIds: ['exp_digital', 'exp_home', 'exp_car'],
    penalize: 30,
    reason: '语义识别：维修服务',
  },
  {
    type: 'expense',
    when: /(?:充话费|话费|流量包|手机费|宽带费|网费)/,
    boostId: 'exp_telecom',
    boostName: '通讯',
    boost: 70,
    penalizeIds: ['exp_digital'],
    penalize: 30,
    reason: '语义识别：通讯费用',
  },
  {
    type: 'expense',
    when: /(?:房租|水费|电费|水电费|燃气费|煤气费|物业费|暖气费|取暖费)/,
    boostId: 'exp_housing',
    boostName: '住房',
    boost: 70,
    penalizeIds: ['exp_home'],
    penalize: 25,
    reason: '语义识别：住房账单',
  },
  {
    type: 'expense',
    when: /(?:还信用卡|还花呗|还白条|还借呗|还贷款|还房贷|还车贷|分期还款)/,
    boostId: 'exp_repay',
    boostName: '还款',
    boost: 75,
    penalizeIds: ['exp_housing', 'exp_car'],
    penalize: 30,
    reason: '语义识别：信用/贷款还款',
  },
  {
    type: 'expense',
    when: /(?:寄快递|发快递|快递费|邮费|运费|顺丰|中通|圆通|韵达|闪送|跑腿费)/,
    boostId: 'exp_express',
    boostName: '快递',
    boost: 70,
    reason: '语义识别：快递物流',
  },
  {
    type: 'expense',
    when: /(?:打车|滴滴|出租车|网约车|地铁|公交|高铁|火车票|动车|共享单车)/,
    boostId: 'exp_transport',
    boostName: '交通',
    boost: 60,
    reason: '语义识别：出行交通',
  },
  {
    type: 'expense',
    when: /(?:请客|请吃饭|聚餐|饭局|酒局|团建|AA聚餐)/,
    boostId: 'exp_food',
    boostName: '餐饮',
    boost: 36,
    reason: '语义识别：聚餐餐饮',
  },
];

function normalizeVoiceText(raw: string): string {
  return raw
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function hasAmountCue(text: string): boolean {
  return /(?:[0-9]|零|一|二|两|三|四|五|六|七|八|九|十|百|千|万|几(?:块|十|百|千)|半百|毛|角|分|块|元|¥|￥)/.test(text);
}

function isPureModifierClause(text: string): boolean {
  const compact = text.replace(/[，,。；;、\s]+/g, '');
  if (!compact) return true;
  // Pure headcount / AA / total / approximate amount / date fragment without an independent item description
  if (/^(?:一共|总共|合计|大概|大约|差不多|约|好像)?(?:[0-9一二两俩三四五六七八九十百千万点多来左右上下到至~-]+(?:块钱|块|元|毛|角|分|个?人|位人)?)?(?:AA|aa|平摊|均摊)?$/.test(compact)) {
    return true;
  }
  if (/^(?:我们|一共|总共)?(?:\d{1,2}|[两俩二三四五六七八九十])(?:个|位)?人(?:AA|aa|平摊|均摊)?$/.test(compact)) {
    return true;
  }
  if (/^(?:昨天|今天|前天|大前天|昨晚|早上|中午|下午|晚上|前两天|前几天)$/.test(compact)) {
    return true;
  }
  return false;
}

/**
 * Split multi-item spoken Chinese utterance into independent clauses without breaking
 * single-item descriptions like "买苹果和香蕉一共25" or "昨天和朋友AA聚餐，一共300，三个人".
 */
export function splitVoiceClauses(normalizedText: string): string[] {
  if (!normalizedText) return [];

  // Step 1: Hard sentence boundaries
  const hardParts = normalizedText
    .split(/[。；;！!？?\n]+/)
    .map(part => part.trim())
    .filter(Boolean);

  const rawPieces: string[] = [];

  for (const part of hardParts) {
    // Step 2: Split on commas and explicit multi-item spoken connectors
    const commaParts = part
      .split(/[，,]+/)
      .map(s => s.trim())
      .filter(Boolean);

    for (const piece of commaParts) {
      // Split on explicit conjunctions ONLY when both sides look substantial
      const connectorSplit = piece
        .split(/(?=(?:还有|另外|顺便|然后|接着|以及|并且|又买了|又花了|又付了|又充了|又吃了|又点了|又打了|再买了|再花了))/)
        .map(s => s.trim())
        .filter(Boolean);
      rawPieces.push(...connectorSplit);
    }
  }

  // Step 3: Merge trailing/leading modifier fragments back with their owning clause
  const merged: string[] = [];
  for (const piece of rawPieces) {
    if (merged.length === 0) {
      merged.push(piece);
      continue;
    }

    const prev = merged[merged.length - 1];
    // If previous piece was just a standalone date/time intro (e.g. "昨天，早饭吃了10块")
    if (isPureModifierClause(prev) && !hasAmountCue(prev)) {
      merged[merged.length - 1] = `${prev} ${piece}`;
      continue;
    }

    // If current piece is a pure modifier (e.g. "三个人", "一共300", "大概50") and previous has no amount OR current has no item noun
    if (isPureModifierClause(piece)) {
      const prevDate = parseVoiceDate(prev);
      const prevAmt = parseVoiceAmount(prev, prevDate.matchedSpans);
      const isHeadcountOrAa = /(?:人|AA|aa|平摊|均摊)/.test(piece);
      if (prevAmt.amount === null || isHeadcountOrAa) {
        merged[merged.length - 1] = `${prev}，${piece}`;
        continue;
      }
    }

    // If previous clause has NO amount at all and current clause starts with an amount/total verb ("一共花了300", "花了50")
    if (/^(?:一共|总共|合计|花了|付了|用了|大概|差不多|约|每[杯份斤个张])/.test(piece)) {
      const prevDate = parseVoiceDate(prev);
      const prevAmt = parseVoiceAmount(prev, prevDate.matchedSpans);
      if (prevAmt.amount === null) {
        merged[merged.length - 1] = `${prev}，${piece}`;
        continue;
      }
    }

    merged.push(piece);
  }

  return merged.filter(item => item.trim().length > 0);
}

interface TypeDetectionResult {
  type: TransactionType;
  inferred: boolean;
}

export function detectTransactionType(text: string): TypeDetectionResult {
  // High-priority EXPENSE patterns that contain words also used in income contexts
  const strongExpenseOverrides = [
    /(?:发红包|发了个?红包|包红包|给.{0,6}发红包|给.{0,6}红包)/,
    /(?:随份子|出份子|份子钱)/,
    /(?:还信用卡|还花呗|还白条|还借呗|还微粒贷|还房贷|还车贷|还贷款|分期还款|还钱给|给.{0,6}还钱)/,
    /(?:先垫付|垫付|代付)/,
    /(?:买彩票|买了.{0,4}彩票)/,
    /(?:买基金|定投基金|买股票|买理财)(?!.*(?:收益|赚|分红|利息))/,
  ];

  // Check if text explicitly indicates RECEIVING (overrides e.g. 份子钱 if "收到份子钱")
  const explicitReceive = /(?:收到|收了|到账|进账|入账|发工资|发了工资|工资|月薪|薪水|薪资|底薪|年终奖|发奖金|奖金|绩效|提成|补贴|津贴|报销|兼职|外快|副业|私单|稿费|理财收益|利息|分红|股息|赚了|挣了|盈利|收红包|抢红包|退税|退款|退费|押金退回|返现|闲鱼卖出|卖出|转卖|卖闲置|中奖|别人还|还我钱|还给我|理赔|赔付|生活费)/.test(
    text
  );

  const hasExpenseOverride = strongExpenseOverrides.some(pattern => pattern.test(text));
  if (hasExpenseOverride && !/(?:收到|收了|到账|进账|入账|退回|退了|报销到账|中奖)/.test(text)) {
    return { type: 'expense', inferred: false };
  }

  if (explicitReceive) {
    // Guard against "买菜补贴家用" or "帮别人买" -> if "买/吃/喝/打车/交/充" + no clear receive cue
    const pureSpendWithKeyword =
      /(?:充话费|交房租|交电费|交水费|交物业|打车|吃了|喝了|点了外卖)/.test(text) &&
      !/(?:报销|退款|退费|补贴|到账|进账)/.test(text);
    if (!pureSpendWithKeyword) {
      return { type: 'income', inferred: false };
    }
  }

  const strongExpense = /(?:花了|花|买了|买|付了|付|消费|交了|充了|给了|吃了|吃|喝了|喝|点了|打车|坐车|寄了|修了|看病|买药|租房|加油|停车|洗车|理发|看电影|团购|网购|下单)/.test(
    text
  );
  return { type: 'expense', inferred: !strongExpense };
}

function tokenizeForHistory(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[0-9.,¥￥，。；;、！？!?()（）【】[\]\s]+/g, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned.split(' ').filter(token => token.length >= 2);
}

/**
 * Rank categories for a given clause and transaction type using:
 * 1. User's personal transaction & template history (adaptive habit learning)
 * 2. Direct match against active category names (supports custom categories!)
 * 3. Weighted Chinese semantic lexicon (all 30 expense + 7 income categories)
 * 4. Contextual disambiguation rules (e.g. 猫零食 -> 宠物, not 零食)
 */
export function rankVoiceCategories(
  text: string,
  type: TransactionType,
  context: VoiceParseContext
): VoiceCategoryCandidate[] {
  const pool = context.categories.filter(cat => cat.type === type);
  if (!pool.length) return [];

  const lower = text.toLowerCase();
  const scoreMap = new Map<string, { score: number; reason?: string; bestSignal: number }>();

  const addScore = (catId: string, delta: number, reason?: string) => {
    const entry = scoreMap.get(catId) ?? { score: 0, bestSignal: 0 };
    entry.score += delta;
    if (reason && delta > entry.bestSignal) {
      entry.bestSignal = delta;
      entry.reason = reason;
    }
    scoreMap.set(catId, entry);
  };

  // Lookup helpers
  const byId = new Map<string, Category>();
  const byName = new Map<string, Category>();
  for (const cat of pool) {
    byId.set(cat.id, cat);
    byName.set(cat.name, cat);
  }

  // Signal 1: Personal history & templates learning
  const historyBoostCount = new Map<string, number>();
  const historyItems = [
    ...(context.templates ?? [])
      .filter(tpl => tpl.type === type && byId.has(tpl.categoryId))
      .map(tpl => ({ categoryId: tpl.categoryId, label: tpl.remark || tpl.name, weight: 2 })),
    ...(context.recentTransactions ?? [])
      .filter(tx => tx.type === type && byId.has(tx.categoryId) && tx.remark)
      .slice(0, 120)
      .map(tx => ({ categoryId: tx.categoryId, label: tx.remark, weight: 1 })),
  ];

  for (const item of historyItems) {
    const tokens = tokenizeForHistory(item.label);
    for (const token of tokens) {
      if (token.length < 2) continue;
      if (lower.includes(token)) {
        const key = `${item.categoryId}:${token}`;
        const prevHits = historyBoostCount.get(key) ?? 0;
        if (prevHits < 3) {
          historyBoostCount.set(key, prevHits + 1);
          const boost = prevHits === 0 ? 44 * item.weight : 10;
          addScore(item.categoryId, boost, `历史习惯：${token}`);
        }
      }
    }
  }

  // Signal 2: Direct active category name match (handles custom categories like 咖啡/育儿/健身)
  for (const cat of pool) {
    const nameLower = cat.name.trim().toLowerCase();
    if (nameLower.length >= 2 && lower.includes(nameLower)) {
      addScore(cat.id, 52, `匹配分类：${cat.name}`);
    }
  }

  // Signal 3: Weighted Chinese semantic lexicon
  for (const rule of SEMANTIC_LEXICON) {
    if (rule.type !== type) continue;
    const target = byId.get(rule.categoryId) ?? byName.get(rule.categoryName);
    if (!target) continue;

    let strongHits = 0;
    for (const kw of rule.strong) {
      if (lower.includes(kw.toLowerCase())) {
        const lenBonus = Math.min(10, Math.max(0, kw.length - 2) * 3);
        const pts = strongHits === 0 ? 40 + lenBonus : 14;
        strongHits += 1;
        addScore(target.id, pts, `语义匹配：${kw}`);
      }
    }

    let mediumHits = 0;
    for (const kw of rule.medium) {
      if (lower.includes(kw.toLowerCase())) {
        const pts = mediumHits === 0 ? 22 : 8;
        mediumHits += 1;
        addScore(target.id, pts, `语义匹配：${kw}`);
      }
    }

    if (rule.weak) {
      for (const kw of rule.weak) {
        if (lower.includes(kw.toLowerCase())) {
          addScore(target.id, 10, `语义参考：${kw}`);
        }
      }
    }
  }

  // Signal 4: Contextual disambiguation rules
  for (const boost of CONTEXTUAL_BOOSTS) {
    if (boost.type !== type) continue;
    if (!boost.when.test(text)) continue;

    const target = byId.get(boost.boostId) ?? byName.get(boost.boostName);
    if (target) {
      addScore(target.id, boost.boost, boost.reason);
    }
    if (boost.penalizeIds && boost.penalize) {
      for (const penId of boost.penalizeIds) {
        const penTarget = byId.get(penId);
        if (penTarget && scoreMap.has(penTarget.id)) {
          addScore(penTarget.id, -boost.penalize);
        }
      }
    }
  }

  // Build sorted candidate list
  const ranked = pool
    .map(cat => {
      const entry = scoreMap.get(cat.id);
      return {
        cat,
        rawScore: entry?.score ?? 0,
        reason: entry?.reason,
      };
    })
    .filter(item => item.rawScore > 0)
    .sort((a, b) => b.rawScore - a.rawScore || a.cat.sortOrder - b.cat.sortOrder);

  // Fallback when nothing matched
  if (!ranked.length) {
    const fallbackIds =
      type === 'expense'
        ? ['exp_shopping', 'exp_daily', 'exp_food']
        : ['inc_other', 'inc_salary', 'inc_bonus'];
    const fallbackCats: Category[] = [];
    for (const id of fallbackIds) {
      const found = byId.get(id);
      if (found) fallbackCats.push(found);
    }
    for (const cat of pool) {
      if (fallbackCats.length >= MAX_CANDIDATES) break;
      if (!fallbackCats.some(c => c.id === cat.id)) fallbackCats.push(cat);
    }
    return fallbackCats.slice(0, MAX_CANDIDATES).map((cat, idx) => ({
      categoryId: cat.id,
      categoryName: cat.name,
      categoryIcon: cat.icon,
      categoryColor: cat.color,
      score: idx === 0 ? 0.3 : 0.2,
      reason: idx === 0 ? '默认推荐分类' : undefined,
    }));
  }

  const maxRaw = Math.max(ranked[0].rawScore, 60);
  const candidates: VoiceCategoryCandidate[] = ranked.slice(0, MAX_CANDIDATES).map(item => ({
    categoryId: item.cat.id,
    categoryName: item.cat.name,
    categoryIcon: item.cat.icon,
    categoryColor: item.cat.color,
    score: Math.min(0.99, Math.max(0.15, Math.round((item.rawScore / maxRaw) * 100) / 100)),
    reason: item.reason,
  }));

  // Ensure at least 3 options are available for easy 1-tap switching if pool allows
  if (candidates.length < Math.min(3, pool.length)) {
    for (const cat of pool) {
      if (candidates.length >= Math.min(3, pool.length)) break;
      if (candidates.some(c => c.categoryId === cat.id)) continue;
      candidates.push({
        categoryId: cat.id,
        categoryName: cat.name,
        categoryIcon: cat.icon,
        categoryColor: cat.color,
        score: 0.15,
      });
    }
  }

  return candidates;
}

function extractAutoTags(text: string, fuzzyFlags: readonly VoiceFuzzyFlag[]): string[] {
  const tags: string[] = [];
  if (fuzzyFlags.includes('aa_split') || /(?:AA|aa|平摊|均摊)/.test(text)) tags.push('AA');
  if (/(?:外卖|美团外卖|饿了么)/.test(text)) tags.push('外卖');
  if (/(?:聚餐|请客|饭局|团建)/.test(text)) tags.push('聚餐');
  if (/(?:出差|差旅)/.test(text)) tags.push('出差');
  if (/(?:垫付|代付)/.test(text)) tags.push('垫付');
  if (/(?:淘宝|天猫|京东|拼多多|网购|抖音商城)/.test(text)) tags.push('网购');
  if (/(?:报销)/.test(text)) tags.push('报销');
  return cleanTags(tags);
}

function extractCleanRemark(
  clause: string,
  dateSpans: readonly TextSpan[],
  amountSpans: readonly TextSpan[],
  fallbackCategoryName: string
): string {
  const masked = maskTextSpans(clause, [...dateSpans, ...amountSpans]);
  let remark = masked
    // Remove leading/trailing discourse connectors & bookkeeping filler verbs
    .replace(/^(?:还有|另外|顺便|然后|接着|以及|并且|又|再|刚才|刚刚|刚刚在|在|我|今天|昨天|前天|刚才)+/g, '')
    .replace(/(?:一共|总共|合计|总计|共计|大概|大约|差不多|左右|上下|块钱|人民币|元整|花了|花费了|花费|消费了|消费|支付了|付了|用了|给了|出了|收了|收到|进账了|入账了|到账了)/g, ' ')
    .replace(/(?:^|\s)(?:买了|买了个|买了一[个份杯碗顿只条双件本张包袋盒瓶]?|吃了|吃了个|吃了一[顿碗盘份个]?|喝了|喝了一[杯瓶罐]?|点了|点了一[份杯碗个]?|交了|充了|发了个?|去)(?=\S)/g, ' ')
    .replace(/[，,。；;、！？!?:：]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip stray leading/trailing particles
  remark = remark.replace(/^[的了个把在给和跟去]+/, '').replace(/[的了呢啊呀吧嘛]+$/, '').trim();

  if (!remark || remark.length < 1) {
    return fallbackCategoryName.slice(0, MAX_REMARK_LENGTH);
  }
  return remark.slice(0, MAX_REMARK_LENGTH);
}

function toConfidenceLevel(score: number): VoiceConfidenceLevel {
  if (score >= 0.78) return 'high';
  if (score >= 0.5) return 'medium';
  return 'low';
}

export function createEmptyVoiceDraft(
  context: VoiceParseContext,
  type: TransactionType = 'expense'
): VoiceDraftItem {
  const today = context.today && /^\d{4}-\d{2}-\d{2}$/.test(context.today) ? context.today : localDateString();
  const pool = context.categories.filter(c => c.type === type);
  const first = pool[0] ?? context.categories[0];
  const candidates: VoiceCategoryCandidate[] = pool.slice(0, MAX_CANDIDATES).map((cat, idx) => ({
    categoryId: cat.id,
    categoryName: cat.name,
    categoryIcon: cat.icon,
    categoryColor: cat.color,
    score: idx === 0 ? 0.5 : 0.2,
  }));

  return {
    draftId: nextDraftId(),
    sourceText: '',
    type,
    amount: null,
    categoryId: first?.id ?? (type === 'expense' ? 'exp_food' : 'inc_other'),
    categoryName: first?.name ?? (type === 'expense' ? '餐饮' : '其它'),
    categoryIcon: first?.icon ?? 'restaurant-outline',
    categoryColor: first?.color ?? '#FF7043',
    remark: '',
    date: today,
    tags: [],
    confidence: 0.3,
    confidenceLevel: 'low',
    isFuzzy: true,
    fuzzyFlags: ['missing_amount'],
    fuzzyHints: ['请补充金额和备注'],
    amountSuggestions: [],
    categoryCandidates: candidates,
    parseSource: 'local',
  };
}

export function parseVoiceLocal(rawText: string, context: VoiceParseContext): VoiceParseResult {
  const normalizedText = normalizeVoiceText(rawText);
  if (!normalizedText) {
    return {
      rawText,
      normalizedText: '',
      items: [],
      parseSource: 'local',
      warnings: [],
    };
  }

  const today = context.today && /^\d{4}-\d{2}-\d{2}$/.test(context.today) ? context.today : localDateString();
  const clauses = splitVoiceClauses(normalizedText);
  const items: VoiceDraftItem[] = [];
  const warnings: string[] = [];

  let inheritedDate: { date: string; isFuzzy: boolean; hint?: string } | null = null;

  for (const clause of clauses) {
    // 1. Parse date (and propagate explicit date across multi-clause utterances like "昨天早饭10块，午饭30块")
    const dateParsed = parseVoiceDate(clause, today);
    let finalDate = dateParsed.date;
    let dateFuzzy = dateParsed.isFuzzy;
    let dateHint = dateParsed.hint;

    if (dateParsed.explicit) {
      inheritedDate = { date: dateParsed.date, isFuzzy: dateParsed.isFuzzy, hint: dateParsed.hint };
    } else if (inheritedDate) {
      finalDate = inheritedDate.date;
      dateFuzzy = inheritedDate.isFuzzy;
      dateHint = inheritedDate.hint;
    }

    // 2. Parse amount (masking date spans first so "3月5号" / "15号" are never mistaken for money)
    const amountParsed = parseVoiceAmount(clause, dateParsed.matchedSpans);

    // 3. Detect transaction type (expense vs income)
    const typeResult = detectTransactionType(clause);

    // 4. Rank semantic categories (personal history + direct name + weighted lexicon + contextual disambiguation)
    const candidates = rankVoiceCategories(clause, typeResult.type, context);
    const topCategory = candidates[0];
    const fallbackCategory =
      context.categories.find(c => c.type === typeResult.type) ?? context.categories[0];

    const selectedId = topCategory?.categoryId ?? fallbackCategory?.id ?? 'exp_shopping';
    const selectedName = topCategory?.categoryName ?? fallbackCategory?.name ?? '购物';
    const selectedIcon = topCategory?.categoryIcon ?? fallbackCategory?.icon ?? 'bag-handle-outline';
    const selectedColor = topCategory?.categoryColor ?? fallbackCategory?.color ?? '#EC407A';

    // 5. Collect fuzzy flags & hints
    const fuzzyFlags: VoiceFuzzyFlag[] = [...amountParsed.fuzzyFlags];
    const fuzzyHints: string[] = [...amountParsed.fuzzyHints];

    if (dateFuzzy) {
      if (!fuzzyFlags.includes('fuzzy_date')) fuzzyFlags.push('fuzzy_date');
      if (dateHint) fuzzyHints.push(dateHint);
    }

    const topScore = topCategory?.score ?? 0.3;
    const secondScore = candidates[1]?.score ?? 0;
    const isWeakCategory = topScore <= 0.35;
    const isCloseCategory = topScore > 0.35 && secondScore >= topScore * 0.82 && candidates.length >= 2;
    if (isWeakCategory || isCloseCategory) {
      fuzzyFlags.push('ambiguous_category');
      if (isWeakCategory) {
        fuzzyHints.push('分类置信度较低，可点击下方分类快速调整');
      } else {
        fuzzyHints.push(`可能属于「${selectedName}」或「${candidates[1].categoryName}」，建议确认`);
      }
    }

    if (typeResult.inferred && isWeakCategory) {
      fuzzyFlags.push('inferred_type');
    }

    // 6. Clean remark & auto tags
    const remark = extractCleanRemark(clause, dateParsed.matchedSpans, amountParsed.matchedSpans, selectedName);
    const tags = extractAutoTags(clause, fuzzyFlags);

    // 7. Compute overall confidence score
    let confidence = 0.9;
    if (amountParsed.amount === null) confidence -= 0.45;
    else if (fuzzyFlags.includes('fuzzy_amount')) confidence -= 0.18;
    if (dateFuzzy) confidence -= 0.08;
    if (isWeakCategory) confidence -= 0.28;
    else if (isCloseCategory) confidence -= 0.12;
    confidence = Math.max(0.15, Math.min(0.98, Math.round(confidence * 100) / 100));

    const isFuzzy =
      amountParsed.isFuzzy ||
      dateFuzzy ||
      fuzzyFlags.includes('missing_amount') ||
      fuzzyFlags.includes('fuzzy_amount') ||
      fuzzyFlags.includes('ambiguous_category') ||
      fuzzyFlags.includes('aa_split');

    items.push({
      draftId: nextDraftId(),
      sourceText: clause,
      type: typeResult.type,
      amount: amountParsed.amount,
      categoryId: selectedId,
      categoryName: selectedName,
      categoryIcon: selectedIcon,
      categoryColor: selectedColor,
      remark,
      date: finalDate,
      tags,
      confidence,
      confidenceLevel: toConfidenceLevel(confidence),
      isFuzzy,
      fuzzyFlags: [...new Set(fuzzyFlags)],
      fuzzyHints: [...new Set(fuzzyHints)],
      amountSuggestions: amountParsed.amountSuggestions,
      categoryCandidates: candidates,
      parseSource: 'local',
    });
  }

  if (items.some(item => item.amount === null)) {
    warnings.push('部分账单未识别到金额，请在下方补充后保存');
  }

  return {
    rawText,
    normalizedText,
    items,
    parseSource: 'local',
    warnings,
  };
}
