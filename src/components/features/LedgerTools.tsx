import { Colors, Typography, Layout, IconSizes } from '../../constants/theme';
import React, { useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, StyleSheet, Switch, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useBookkeeping } from '../../context/BookkeepingContext';
import * as db from '../../database/db';
import * as features from '../../database/features';
import { ACCENTS, RecurringRule, categoryBudgetProgress, reminderCalendar } from '../../utils/advanced';
import { localDateString, shiftMonth } from '../../utils/calendar';
import { exportTextFile } from '../../utils/exportTextFile';
import { TransactionDatePicker } from '../add/TransactionDatePicker';
import { PrivacySettings } from './Privacy';
import { Alert } from '../common/AppDialog';
import { FormInput } from '../common/FormInput';
import { HeaderFrame } from '../common/HeaderFrame';
export type ToolSection = 'books' | 'budgets' | 'recurring' | 'preferences' | 'privacy';
const TITLES = { books: '账本管理', budgets: '分类预算', recurring: '定时记账', preferences: '记账偏好', privacy: '隐私锁' };
const FREQUENCIES = { daily: '每天', weekly: '每周', monthly: '每月', yearly: '每年' };
const ActionButton = ({ label, onPress, active = false }: {
    label: string;
    onPress: () => void;
    active?: boolean;
}) => { const { preferences } = useBookkeeping(); return <TouchableOpacity key={label} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.chip, active && { backgroundColor: preferences.accent }]}><Text style={styles.buttonText}>{label}</Text></TouchableOpacity>; };
const parseAmount = (text: string) => { if (!/^\d+(\.\d{1,2})?$/.test(text) || Number(text) > 99999999.99)
    throw new Error('请输入有效金额，最多两位小数'); return Number(text); };
export function LedgerTools({ section, onClose }: {
    section: ToolSection;
    onClose: () => void;
}) {
    const { preferences } = useBookkeeping();
    return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
      <HeaderFrame accent={preferences.accent}><View style={[styles.header, { backgroundColor: preferences.accent }]}><Text style={styles.title}>{TITLES[section]}</Text><TouchableOpacity style={styles.headerButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="关闭记账工具"><Text style={styles.buttonText}>完成</Text></TouchableOpacity></View></HeaderFrame>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {section === 'books' ? <BookManager onClose={onClose}/> : section === 'budgets' ? <CategoryBudgets /> : section === 'recurring' ? <RecurringManager /> : section === 'privacy' ? <PrivacySettings /> : <Preferences />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}
function BookManager({ onClose }: {
    onClose: () => void;
}) {
    const { books, activeBookId, switchBook, refreshData, money, preferences } = useBookkeeping();
    const [name, setName] = useState('');
    const [editing, setEditing] = useState<string>();
    const [error, setError] = useState('');
    const rows = db.getAllTransactions(true);
    const save = () => { try {
        features.saveBook(name, editing);
        refreshData();
        setName('');
        setEditing(undefined);
        setError('');
    }
    catch (cause) {
        setError((cause as Error).message);
    } };
    return <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.hint}>生活、旅行、家庭收支分开记。各账本的账单、模板和预算独立保存。</Text>
    <Text style={styles.label}>{editing ? '修改账本名称' : '新增账本'}</Text>
    <FormInput accent={preferences.accent} value={name} onChangeText={setName} maxLength={20} placeholder="例如：旅行账本" accessibilityLabel="账本名称" onSubmitEditing={save}/>
    <View style={styles.row}>{<ActionButton key={'保存账本'} label={'保存账本'} onPress={save} active={true}/>}{editing ? <ActionButton key={'取消修改账本'} label={'取消修改账本'} onPress={() => { setEditing(undefined); setName(''); }}/> : null}</View>
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    {books.map(book => {
            const transactions = rows.filter(row => (row.bookId || 'default') === book.id);
            const balance = transactions.reduce((sum, row) => sum + Math.round(row.amount * 100) * (row.type === 'income' ? 1 : -1), 0) / 100;
            return <View key={book.id} style={styles.card}>
        <TouchableOpacity style={styles.row} onPress={() => { switchBook(book.id); onClose(); }} accessibilityRole="button" accessibilityLabel={`切换账本 ${book.name}`}>
          <View style={[styles.bookIcon, { backgroundColor: book.color }]}><Ionicons name="book-outline" size={IconSizes.control} color={Colors.textDark}/></View>
          <View style={styles.fill}><Text style={styles.cardTitle}>{book.name}</Text><Text style={styles.hint}>{transactions.length} 笔 · 累计结余 ¥{money(balance)}</Text></View>
          {activeBookId === book.id ? <Ionicons name="checkmark-circle-outline" size={IconSizes.navigation} color={Colors.textRegular}/> : <Ionicons name="chevron-forward" size={IconSizes.control} color={Colors.textMuted}/>}
        </TouchableOpacity>
        <View style={styles.row}>{<ActionButton key={`改名 ${book.name}`} label={`改名 ${book.name}`} onPress={() => { setEditing(book.id); setName(book.name); }}/>}{book.id !== 'default' ? <ActionButton key={`删除账本 ${book.name}`} label={`删除账本 ${book.name}`} onPress={() => Alert.alert('删除空账本', '有账单的账本会保留，避免误删记录。', [{ text: '取消', style: 'cancel' }, { text: '删除', style: 'destructive', onPress: () => { try {
                        features.deleteBook(book.id);
                        refreshData();
                    }
                    catch (cause) {
                        setError((cause as Error).message);
                    } } }])}/> : null}</View>
      </View>;
        })}
  </ScrollView>;
}
function CategoryBudgets() {
    const { categories, currentYear, currentMonth, recentTransactions, activeBookId, preferences, budget, updateBudget, refreshData, money, dataVersion } = useBookkeeping();
    const yearMonth = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
    const [categoryId, setCategoryId] = useState(categories.find(category => category.type === 'expense')?.id || '');
    const [amount, setAmount] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    void dataVersion;
    const budgets = categoryBudgetProgress(recentTransactions, features.getCategoryBudgets(), activeBookId, yearMonth, preferences.startDay);
    const save = () => { try {
        if (!categoryId)
            throw new Error('请先添加支出分类');
        features.setCategoryBudget(categoryId, yearMonth, parseAmount(amount));
        refreshData();
        setAmount('');
        setError('');
    }
    catch (cause) {
        setError((cause as Error).message);
    } };
    const copy = () => {
        const [y, m] = shiftMonth(currentYear, currentMonth, -1);
        const previous = `${y}-${String(m).padStart(2, '0')}`;
        setNotice('');
        try {
            const copied = features.copyCategoryBudgets(previous, yearMonth);
            refreshData();
            setError('');
            setNotice(copied ? `已沿用 ${copied} 个分类预算，保留本月已有预算。` : '没有可沿用的预算：上月未设置，或本月已经设置。');
        }
        catch {
            setError('预算未能保存，本月预算保持不变，请重试');
        }
    };
    return <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.cardTitle}>{currentYear}年{currentMonth}月 · 总预算 ¥{money(budget)}</Text>
    <Text style={styles.hint}>分类预算独立跟踪，不重复计入总预算。填写 0 可取消该分类预算。</Text>
    <ScrollView horizontal contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}>{categories.filter(category => category.type === 'expense').map(category => <ActionButton key={category.name} label={category.name} onPress={() => { setCategoryId(category.id); setAmount(String(budgets.find(item => item.categoryId === category.id)?.amount || '')); }} active={categoryId === category.id}/>)}</ScrollView>
    <FormInput accent={preferences.accent} variant="amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="分类预算金额" accessibilityLabel="分类预算金额"/>
    <View style={styles.row}>{<ActionButton key={'保存分类预算'} label={'保存分类预算'} onPress={save} active={true}/>}{<ActionButton key={'沿用上月分类预算'} label={'沿用上月分类预算'} onPress={copy}/>}</View>
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    {notice ? <Text style={styles.hint} accessibilityLiveRegion="polite">{notice}</Text> : null}
    {!budgets.length ? <Text style={styles.empty}>还没有分类预算，选一个分类开始设置。</Text> : budgets.map(item => <View style={styles.card} key={item.categoryId}>
      <View style={styles.between}><Text style={styles.cardTitle}>{categories.find(category => category.id === item.categoryId)?.name || '已删除分类'}</Text><Text style={styles.hint}>预算 ¥{money(item.amount)}</Text></View>
      <Text style={[styles.budgetValue, item.remaining < 0 && styles.dangerText]}>{item.remaining < 0 ? '已超出' : '还可用'} ¥{money(Math.abs(item.remaining))}</Text>
      <View style={styles.track}><View style={[styles.progress, { width: `${Math.min(100, item.spent / item.amount * 100)}%`, backgroundColor: item.remaining < 0 ? '#E45555' : preferences.accent }]}/></View>
      <Text style={styles.hint}>已用 ¥{money(item.spent)} · {Math.round(item.spent / item.amount * 100)}%</Text>
      <View style={styles.row}>{<ActionButton key={'修改预算 ' + (categories.find(category => category.id === item.categoryId)?.name || '')} label={'修改预算 ' + (categories.find(category => category.id === item.categoryId)?.name || '')} onPress={() => { setCategoryId(item.categoryId); setAmount(String(item.amount)); }}/>}{<ActionButton key={'取消预算 ' + (categories.find(category => category.id === item.categoryId)?.name || '已删除分类')} label={'取消预算 ' + (categories.find(category => category.id === item.categoryId)?.name || '已删除分类')} onPress={() => { features.setCategoryBudget(item.categoryId, yearMonth, 0); refreshData(); }}/>}</View>
    </View>)}
    {budget === 0 ? <ActionButton key={'设置总预算为分类预算合计'} label={'设置总预算为分类预算合计'} onPress={() => updateBudget(budgets.reduce((sum, item) => sum + item.amount, 0))}/> : null}
  </ScrollView>;
}
function RecurringManager() {
    const { categories, activeBookId, refreshData, runRecurring, money, dataVersion, preferences } = useBookkeeping();
    const [editing, setEditing] = useState<RecurringRule | null | undefined>(undefined);
    const [name, setName] = useState('');
    const [amount, setAmount] = useState('');
    const [remark, setRemark] = useState('');
    const [type, setType] = useState<'expense' | 'income'>('expense');
    const [categoryId, setCategoryId] = useState('');
    const [frequency, setFrequency] = useState<RecurringRule['frequency']>('monthly');
    const [startDate, setStartDate] = useState(localDateString());
    const [endDate, setEndDate] = useState('');
    const [dateField, setDateField] = useState<'start' | 'end'>();
    const [error, setError] = useState('');
    const [showAllUpcoming, setShowAllUpcoming] = useState(false);
    void dataVersion;
    const rules = features.getRecurringRules().filter(rule => rule.bookId === activeBookId);
    const upcoming = features.getUpcomingRecurring({ bookId: activeBookId, days: 30, limit: 200 });
    const edit = (rule: RecurringRule | null) => { setEditing(rule); setName(rule?.name || ''); setAmount(rule ? String(rule.content.amount) : ''); setRemark(rule?.content.remark || ''); setType(rule?.content.type || 'expense'); setCategoryId(rule?.content.categoryId || ''); setFrequency(rule?.frequency || 'monthly'); setStartDate(rule?.startDate || localDateString()); setEndDate(rule?.endDate || ''); setError(''); };
    const save = () => {
        try {
            const category = categories.find(item => item.id === categoryId && item.type === type);
            if (!category)
                throw new Error('请选择收支分类');
            const value = parseAmount(amount);
            if (value <= 0)
                throw new Error('金额需大于 0');
            const scheduleChanged = !!editing && (editing.startDate !== startDate || editing.frequency !== frequency);
            features.saveRecurringRule({ id: editing?.id || 'rule_' + Date.now().toString(36), name: name.trim(), bookId: activeBookId, frequency, startDate, endDate: endDate || undefined,
                nextDate: editing && !scheduleChanged ? editing.nextDate : startDate, enabled: scheduleChanged ? true : editing?.enabled ?? true,
                completed: scheduleChanged ? false : editing?.completed,
                content: { amount: value, type, bookId: activeBookId, categoryId, categoryName: category.name, categoryIcon: category.icon, categoryColor: category.color, remark, date: startDate, tags: editing?.content.tags } });
            setEditing(undefined);
            refreshData();
            runRecurring();
            setError('');
        }
        catch (cause) {
            setError((cause as Error).message);
        }
    };
    const toggle = (rule: RecurringRule) => {
        try {
            features.setRecurringEnabled(rule.id, !rule.enabled);
            refreshData();
            runRecurring();
            setError('');
        } catch (cause) {
            setError((cause as Error).message);
        }
    };
    const skip = (rule: RecurringRule) => Alert.alert('跳过下一期', `「${rule.name}」在 ${rule.nextDate} 的账单将不再自动生成，之后仍按原周期记账。`, [
        { text: '取消', style: 'cancel' },
        { text: '确认跳过', onPress: () => {
            try {
                features.skipRecurringOccurrence(rule.id);
                refreshData();
                setError('');
            } catch (cause) { setError((cause as Error).message); }
        } },
    ]);
    return <View style={styles.fill}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.hint}>房租、工资、订阅不用每次重填。打开应用时补记到期账单，刷新不会重复；应用关闭期间不会在后台运行。</Text>
      {editing === undefined ? <>
        {<ActionButton key={'新增定时记账'} label={'新增定时记账'} onPress={() => edit(null)} active={true}/>}
        {!rules.length ? <Text style={styles.empty}>还没有定时规则</Text> : rules.map(rule => <View key={rule.id} style={styles.card}>
          <View style={styles.between}><Text style={[styles.cardTitle, styles.shrink]}>{rule.name}</Text><Text style={styles.budgetValue}>¥{money(rule.content.amount)}</Text></View>
          <Text style={styles.hint}>{FREQUENCIES[rule.frequency]} · {rule.content.categoryName} · {features.isRecurringFinished(rule) ? '已结束' : rule.enabled ? `下次 ${rule.nextDate}` : '已暂停'}{rule.endDate ? ` · 截至 ${rule.endDate}` : ''}</Text>
          <View style={styles.row}>
            <ActionButton label={`修改规则 ${rule.name}`} onPress={() => edit(rule)}/>
            {!features.isRecurringFinished(rule) ? <ActionButton label={`${rule.enabled ? '暂停' : '恢复'}规则 ${rule.name}`} onPress={() => toggle(rule)}/> : null}
            {rule.enabled && !features.isRecurringFinished(rule) ? <ActionButton label={`跳过下一期 ${rule.name}`} onPress={() => skip(rule)}/> : null}
            <ActionButton label={`删除规则 ${rule.name}`} onPress={() => Alert.alert('删除定时规则', '已有账单会保留，之后不再自动生成。', [{ text: '取消', style: 'cancel' }, { text: '删除', style: 'destructive', onPress: () => { try { features.deleteRecurringRule(rule.id); refreshData(); setError(''); } catch (cause) { setError((cause as Error).message); } } }])}/>
          </View>
        </View>)}
        <Text style={styles.label}>未来 30 天待记账单</Text>
        <Text style={styles.hint}>只预览启用规则的计划，尚未计入收支。暂停期间的账单在恢复时不会补记。</Text>
        {!upcoming.length ? <Text style={styles.empty}>未来 30 天没有待记账单</Text> : <View style={styles.card}>
          {(showAllUpcoming ? upcoming : upcoming.slice(0, 10)).map(item => <View key={`${item.ruleId}_${item.date}`} style={styles.upcomingRow}>
            <View style={styles.fill}><Text style={styles.text}>{item.name}</Text><Text style={styles.hint}>{item.date} · {item.categoryName}</Text></View>
            <Text style={styles.upcomingAmount}>{item.type === 'expense' ? '−' : '+'}¥{money(item.amount)}</Text>
          </View>)}
          {upcoming.length > 10 ? <ActionButton label={showAllUpcoming ? '收起待记账单' : `展开待记账单（${upcoming.length} 笔）`} onPress={() => setShowAllUpcoming(!showAllUpcoming)}/> : null}
          {upcoming.length === 200 ? <Text style={styles.hint}>计划较多，当前显示前 200 笔。</Text> : null}
        </View>}
      </> : <>
        <Text style={styles.label}>规则名称</Text><FormInput accent={preferences.accent} value={name} onChangeText={setName} maxLength={30} accessibilityLabel="定时规则名称" placeholder="例如：每月房租"/>
        <Text style={styles.label}>金额</Text><FormInput accent={preferences.accent} variant="amount" value={amount} onChangeText={setAmount} accessibilityLabel="定时金额" keyboardType="decimal-pad"/>
        <View style={styles.row}>{<ActionButton key={'定时支出'} label={'定时支出'} onPress={() => { setType('expense'); setCategoryId(''); }} active={type === 'expense'}/>}{<ActionButton key={'定时收入'} label={'定时收入'} onPress={() => { setType('income'); setCategoryId(''); }} active={type === 'income'}/>}</View>
        <ScrollView horizontal contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}>{categories.filter(category => category.type === type).map(category => <ActionButton key={'选择 ' + category.name} label={'选择 ' + category.name} onPress={() => setCategoryId(category.id)} active={categoryId === category.id}/>)}</ScrollView>
        <Text style={styles.label}>重复周期</Text><View style={styles.row}>{(Object.keys(FREQUENCIES) as RecurringRule['frequency'][]).map(value => <ActionButton key={FREQUENCIES[value]} label={FREQUENCIES[value]} onPress={() => setFrequency(value)} active={frequency === value}/>)}</View>
        <View style={styles.row}>{<ActionButton key={'开始日期 ' + startDate} label={'开始日期 ' + startDate} onPress={() => setDateField('start')}/>}{<ActionButton key={'结束日期 ' + (endDate || '不限')} label={'结束日期 ' + (endDate || '不限')} onPress={() => setDateField('end')}/>}{endDate ? <ActionButton key={'取消结束日期'} label={'取消结束日期'} onPress={() => setEndDate('')}/> : null}</View>
        <FormInput accent={preferences.accent} value={remark} onChangeText={setRemark} maxLength={120} placeholder="备注（选填）" accessibilityLabel="定时备注"/>
        <View style={styles.row}>{<ActionButton key={'保存定时规则'} label={'保存定时规则'} onPress={save} active={true}/>}{<ActionButton key={'取消编辑规则'} label={'取消编辑规则'} onPress={() => setEditing(undefined)}/>}</View>
      </>}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    </ScrollView>
    {dateField ? <TransactionDatePicker value={dateField === 'start' ? startDate : endDate || startDate} onClose={() => setDateField(undefined)} onSelect={date => { if (dateField === 'start')
        setStartDate(date);
    else
        setEndDate(date); setDateField(undefined); }}/> : null}
  </View>;
}
function Preferences() {
    const { preferences, updatePreferences } = useBookkeeping();
    const [startDay, setStartDay] = useState(String(preferences.startDay));
    const [time, setTime] = useState(preferences.reminderTime);
    const [error, setError] = useState('');
    const save = () => { const day = Number(startDay); if (!Number.isInteger(day) || day < 1 || day > 28 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        setError('周期起始日需为 1–28，提醒时间格式为 21:00');
        return;
    } try {
        updatePreferences({ startDay: day, reminderTime: time });
        setError('已保存');
    }
    catch {
        setError('设置未能保存，请重试');
    } };
    const exportReminder = async () => { try {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
            throw new Error('时间格式应为 21:00');
        await exportTextFile(reminderCalendar(time), '每日记账提醒.ics', { mimeType: 'text/calendar', title: '添加每日记账提醒', uti: 'public.calendar-event' });
    }
    catch (cause) {
        setError((cause as Error).message);
    } };
    return <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <View style={styles.card}><View style={styles.between}><View style={styles.fill}><Text style={styles.cardTitle}>隐藏金额</Text><Text style={styles.hint}>首页、明细和图表的金额用圆点显示</Text></View><Switch value={preferences.hideAmounts} onValueChange={hideAmounts => updatePreferences({ hideAmounts })} accessibilityLabel="隐藏账本金额"/></View></View>
    <Text style={styles.label}>主题主色</Text><View style={styles.row}>{ACCENTS.map((accent, index) => <TouchableOpacity key={accent} style={[styles.color, { backgroundColor: accent }]} onPress={() => updatePreferences({ accent })} accessibilityRole="button" accessibilityLabel={`主题 ${['经典黄', '薄荷绿', '樱花粉', '晴空蓝'][index]}`}><Ionicons name={accent === preferences.accent ? 'checkmark' : 'ellipse-outline'} size={IconSizes.control} color={Colors.textRegular}/></TouchableOpacity>)}</View>
    <Text style={styles.label}>分类顺序</Text><View style={styles.row}>{<ActionButton key={'最近使用优先'} label={'最近使用优先'} onPress={() => updatePreferences({ categorySort: 'recent' })} active={preferences.categorySort === 'recent'}/>}{<ActionButton key={'使用自定义排序'} label={'使用自定义排序'} onPress={() => updatePreferences({ categorySort: 'manual' })} active={preferences.categorySort === 'manual'}/>}</View>
    <Text style={styles.label}>每月起始日（1–28）</Text><FormInput accent={preferences.accent} suffix="日" style={{ textAlign: 'right', fontVariant: ['tabular-nums'] }} value={startDay} onChangeText={setStartDay} keyboardType="number-pad" maxLength={2} accessibilityLabel="每月记账起始日"/>
    <Text style={styles.hint}>例如设置 25 日后，11 月账期为 11 月 25 日至 12 月 24 日。预算、明细和月度统计同步使用该周期；日历按自然月显示。</Text>
    <View style={[styles.between, { marginVertical: 16 }]}><Text style={styles.cardTitle}>每日记账提醒</Text><Switch value={preferences.reminderEnabled} onValueChange={reminderEnabled => updatePreferences({ reminderEnabled })} accessibilityLabel="开启每日记账提醒"/></View>
    <FormInput accent={preferences.accent} style={{ textAlign: 'right', fontVariant: ['tabular-nums'] }} value={time} onChangeText={setTime} placeholder="21:00" maxLength={5} accessibilityLabel="记账提醒时间"/>
    <Text style={styles.hint}>应用内会在设定时间提示。需要关闭应用后仍收到提醒，可将每日提醒添加到系统日历；由日历应用管理通知。</Text>
    <View style={styles.row}>{<ActionButton key={'保存记账偏好'} label={'保存记账偏好'} onPress={save} active={true}/>}{<ActionButton key={'添加到系统日历'} label={'添加到系统日历'} onPress={() => { void exportReminder(); }}/>}</View>
    {error ? <Text style={styles.hint} accessibilityLiveRegion="polite">{error}</Text> : null}
  </ScrollView>;
}
const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: Colors.cardBackground, width: '100%', maxWidth: 720, alignSelf: 'center' }, fill: { flex: 1, minHeight: 0, minWidth: 0 },
    header: { minHeight: 56, backgroundColor: Colors.primaryYellow, paddingHorizontal: Layout.page, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    headerButton: { minHeight: Layout.touch, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
    title: { ...Typography.title, color: Colors.textDark }, content: { padding: Layout.page, paddingBottom: 32, gap: 12 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }, between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
    text: { ...Typography.body, color: Colors.textDark }, buttonText: { ...Typography.bodyStrong, color: Colors.textDark }, hint: { ...Typography.caption, color: Colors.textSecondary }, label: { ...Typography.bodyStrong, color: Colors.textRegular, marginTop: 12 },
    chip: { minHeight: Layout.touch, maxWidth: '100%', paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background, borderRadius: Layout.controlRadius },
    active: { backgroundColor: Colors.primaryYellowLight }, shrink: { flexShrink: 1, minWidth: 0 },
    upcomingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
    upcomingAmount: { ...Typography.bodyStrong, color: Colors.textDark, fontVariant: ['tabular-nums'], textAlign: 'right' },
    card: { backgroundColor: Colors.background, padding: Layout.page, borderRadius: Layout.cardRadius, gap: 12 },
    cardTitle: { ...Typography.section, color: Colors.textDark },
    bookIcon: { width: Layout.touch, height: Layout.touch, borderRadius: Layout.controlRadius, alignItems: 'center', justifyContent: 'center' },
    error: { ...Typography.caption, color: '#B42318' }, dangerText: { color: '#B42318' },
    empty: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center', paddingVertical: 32 },
    budgetValue: { ...Typography.section, color: Colors.textDark, fontVariant: ['tabular-nums'] },
    track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: Colors.borderRegular }, progress: { height: 6 },
    color: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
