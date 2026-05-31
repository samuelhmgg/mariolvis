import React, { useState, useMemo } from 'react';
import { Modal, StyleSheet, Text, View, TouchableOpacity, ScrollView, Dimensions, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

// Note: Implement basic helpers to be safe since date-fns might not be in package.json.
const getDaysInMonth = (year, month) => {
    const date = new Date(year, month, 1);
    const days = [];

    // Day of week of the 1st
    const firstDay = date.getDay(); // 0 (Sun) to 6 (Sat)

    // Fill previous month days
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = firstDay - 1; i >= 0; i--) {
        days.push({
            day: prevMonthLastDay - i,
            month: month - 1,
            year: year,
            isCurrentMonth: false,
            date: new Date(year, month - 1, prevMonthLastDay - i)
        });
    }

    // Current month days
    const lastDay = new Date(year, month + 1, 0).getDate();
    for (let i = 1; i <= lastDay; i++) {
        days.push({
            day: i,
            month: month,
            year: year,
            isCurrentMonth: true,
            date: new Date(year, month, i)
        });
    }

    // Next month days to complete 42 cells (6 rows)
    const remaining = 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
        days.push({
            day: i,
            month: month + 1,
            year: year,
            isCurrentMonth: false,
            date: new Date(year, month + 1, i)
        });
    }

    return days;
};

const MONTHS = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const DAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export default function RangeCalendarModal({ visible, onClose, onSelectRange }) {
    const { colors, isDark } = useTheme();
    const [currentDate, setCurrentDate] = useState(new Date());
    const [startDate, setStartDate] = useState(null);
    const [endDate, setEndDate] = useState(null);

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const days = useMemo(() => getDaysInMonth(year, month), [year, month]);

    const handleDayPress = (date) => {
        // Bloquear selección de fechas futuras
        const todayAtZero = new Date();
        todayAtZero.setHours(0, 0, 0, 0);
        if (date > todayAtZero) return;

        if (!startDate || (startDate && endDate)) {
            setStartDate(date);
            setEndDate(null);
        } else if (startDate && !endDate) {
            if (date < startDate) {
                setStartDate(date);
            } else {
                setEndDate(date);
            }
        }
    };

    const isSelected = (date) => {
        if (startDate && isSameDayNative(date, startDate)) return true;
        if (endDate && isSameDayNative(date, endDate)) return true;
        return false;
    };

    const isBetween = (date) => {
        if (startDate && endDate) {
            return date > startDate && date < endDate;
        }
        return false;
    };

    const isSameDayNative = (d1, d2) => {
        return d1.getFullYear() === d2.getFullYear() &&
            d1.getMonth() === d2.getMonth() &&
            d1.getDate() === d2.getDate();
    };

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
    const nextMonth = () => {
        // No permitir navegar al futuro si el mes actual es el mes de hoy
        const nextDate = new Date(year, month + 1, 1);
        if (nextDate > today && nextDate.getMonth() !== today.getMonth()) return;
        setCurrentDate(nextDate);
    };

    const handleConfirm = () => {
        if (startDate) {
            const finalEnd = endDate || startDate;
            onSelectRange(startDate, finalEnd);
            onClose();
            setStartDate(null);
            setEndDate(null);
        }
    };

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
                <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
                <View style={[styles.card, { backgroundColor: colors.menuCard, borderColor: colors.border }]}>
                    <View style={styles.header}>
                        <TouchableOpacity onPress={prevMonth} style={[styles.navBtn, { backgroundColor: isDark ? colors.surfaceSecondary : '#F7FAFC' }]}>
                            <Ionicons name="chevron-back" size={20} color={colors.primary} />
                        </TouchableOpacity>
                        <Text style={[styles.monthTitle, { color: colors.text }]}>{MONTHS[month]} {year}</Text>
                        <TouchableOpacity
                            onPress={nextMonth}
                            style={[styles.navBtn, { backgroundColor: isDark ? colors.surfaceSecondary : '#F7FAFC' }, (year >= today.getFullYear() && month >= today.getMonth()) && { opacity: 0.3 }]}
                            disabled={year >= today.getFullYear() && month >= today.getMonth()}
                        >
                            <Ionicons name="chevron-forward" size={20} color={colors.primary} />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.daysHeader}>
                        {DAYS_SHORT.map(d => (
                            <Text key={d} style={[styles.dayHeaderCell, { color: colors.textTertiary }]}>{d}</Text>
                        ))}
                    </View>

                    <View style={styles.grid}>
                        {days.map((item, idx) => {
                            const selected = isSelected(item.date);
                            const between = isBetween(item.date);
                            const isStart = startDate && isSameDayNative(item.date, startDate);
                            const isEnd = endDate && isSameDayNative(item.date, endDate);
                            const isTodayValue = isSameDayNative(item.date, today);
                            const isFuture = item.date > today;

                            const themeBetweenColor = isDark ? 'rgba(59, 130, 246, 0.2)' : '#EBF8FF';

                            return (
                                <TouchableOpacity
                                    key={idx}
                                    style={[
                                        styles.dayCell,
                                        between && { backgroundColor: themeBetweenColor },
                                        isStart && endDate && [styles.dayCellStart, { backgroundColor: themeBetweenColor }],
                                        isEnd && [styles.dayCellEnd, { backgroundColor: themeBetweenColor }],
                                    ]}
                                    onPress={() => {
                                        if (isFuture) return;
                                        handleDayPress(item.date);
                                    }}
                                    disabled={isFuture}
                                >
                                    <View style={[
                                        styles.dayNumberCircle,
                                        selected && [styles.dayNumberSelected, { backgroundColor: colors.primary }],
                                        isTodayValue && !selected && [styles.dayNumberToday, { borderColor: colors.primary, backgroundColor: isDark ? 'rgba(59, 130, 246, 0.1)' : '#EBF8FF' }],
                                        !item.isCurrentMonth && styles.dayNumberOff,
                                        isFuture && { opacity: 0.15 }
                                    ]}>
                                        <Text style={[
                                            styles.dayText,
                                            { color: colors.textSecondary },
                                            selected && styles.dayTextSelected,
                                            isTodayValue && !selected && [styles.dayTextToday, { color: colors.primary }],
                                            !item.isCurrentMonth && { color: colors.textTertiary }
                                        ]}>
                                            {item.day}
                                        </Text>
                                    </View>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <View style={[styles.footer, { borderTopColor: colors.border }]}>
                        <View style={styles.rangeInfo}>
                            <Text style={[styles.rangeLabel, { color: colors.textSecondary }]}>Rango:</Text>
                            <Text style={[styles.rangeValue, { color: colors.primary }]}>
                                {startDate ? startDate.toLocaleDateString() : '---'}
                                {endDate ? ` al ${endDate.toLocaleDateString()}` : ''}
                            </Text>
                        </View>
                        <View style={styles.btnRow}>
                            <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: isDark ? colors.surfaceSecondary : '#F7FAFC', borderColor: colors.border }]} onPress={onClose}>
                                <Text style={[styles.cancelBtnText, { color: colors.textTertiary }]}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.confirmBtn, { backgroundColor: colors.primary }, !startDate && styles.confirmBtnDisabled]}
                                onPress={handleConfirm}
                                disabled={!startDate}
                            >
                                <Text style={styles.confirmBtnText}>Confirmar</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    dismissArea: { ...StyleSheet.absoluteFillObject },
    card: { borderRadius: 25, padding: 20, width: Dimensions.get('window').width * 0.9, maxWidth: 400, elevation: 20, borderWidth: 0.5 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
    navBtn: { padding: 10, borderRadius: 12 },
    monthTitle: { fontSize: 18, fontWeight: 'bold' },
    daysHeader: { flexDirection: 'row', marginBottom: 10 },
    dayHeaderCell: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: 'bold' },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    dayCell: { width: '14.28%', height: 45, justifyContent: 'center', alignItems: 'center', marginVertical: 2 },
    dayCellStart: { borderTopLeftRadius: 22, borderBottomLeftRadius: 22 },
    dayCellEnd: { borderTopRightRadius: 22, borderBottomRightRadius: 22 },
    dayNumberCircle: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
    dayNumberSelected: {},
    dayNumberToday: { borderWidth: 0.5 },
    dayNumberOff: { opacity: 0.3 },
    dayText: { fontSize: 14, fontWeight: '500' },
    dayTextSelected: { color: 'white', fontWeight: 'bold' },
    dayTextToday: { fontWeight: 'bold' },
    footer: { marginTop: 25, borderTopWidth: 0.3, paddingTop: 20 },
    rangeInfo: { flexDirection: 'row', alignItems: 'center', marginBottom: 20, gap: 10 },
    rangeLabel: { fontSize: 14, fontWeight: 'bold' },
    rangeValue: { fontSize: 14, fontWeight: 'bold' },
    btnRow: { flexDirection: 'row', gap: 10 },
    cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 15, alignItems: 'center', borderWidth: 0.5 },
    cancelBtnText: { fontWeight: 'bold' },
    confirmBtn: { flex: 2, paddingVertical: 14, borderRadius: 15, alignItems: 'center' },
    confirmBtnDisabled: { opacity: 0.5 },
    confirmBtnText: { color: 'white', fontWeight: 'bold' },
});
