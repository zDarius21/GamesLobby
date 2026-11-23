import Ionicons from '@expo/vector-icons/Ionicons';
import { ComponentProps, ComponentRef, forwardRef, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  PressableProps,
  ScrollView,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  View,
  ViewProps,
} from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Screen({
  children,
  scroll,
  edges = ['top', 'left', 'right'],
  className,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  className?: string;
}) {
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-white dark:bg-black">
      {scroll ? (
        <ScrollView
          contentContainerClassName={cx('px-4 pb-10', className)}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View className={cx('flex-1 px-4', className)}>{children}</View>
      )}
    </SafeAreaView>
  );
}

type TextVariant = 'title' | 'heading' | 'body' | 'muted' | 'caption';
const textStyles: Record<TextVariant, string> = {
  title: 'text-3xl font-bold text-slate-900 dark:text-neutral-50',
  heading: 'text-lg font-semibold text-slate-900 dark:text-neutral-50',
  body: 'text-base text-slate-800 dark:text-neutral-100',
  muted: 'text-base text-slate-500 dark:text-neutral-400',
  caption: 'text-xs text-slate-500 dark:text-neutral-400',
};

export function AppText({
  variant = 'body',
  className,
  ...props
}: TextProps & { variant?: TextVariant; className?: string }) {
  return <Text className={cx(textStyles[variant], className)} {...props} />;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const buttonStyles: Record<ButtonVariant, { box: string; text: string }> = {
  primary: { box: 'bg-indigo-600 dark:bg-blue-600', text: 'text-white' },
  secondary: {
    box: 'bg-slate-100 dark:bg-neutral-900',
    text: 'text-slate-900 dark:text-neutral-100',
  },
  ghost: { box: 'bg-transparent', text: 'text-indigo-600 dark:text-sky-400' },
  danger: { box: 'bg-red-50 dark:bg-red-950', text: 'text-red-600 dark:text-red-400' },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  className,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const s = buttonStyles[variant];
  const { colors } = useTheme();
  const iconColor = variant === 'primary' ? '#fff' : variant === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      className={cx(
        'min-h-14 flex-row items-center justify-center gap-2 rounded-2xl px-5 active:opacity-70',
        s.box,
        (disabled || loading) && 'opacity-50',
        className,
      )}
    >
      {loading ? (
        <ActivityIndicator color={iconColor} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={20} color={iconColor} />}
          <Text className={cx('text-base font-semibold', s.text)}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Card({ className, ...props }: ViewProps & { className?: string }) {
  return <View className={cx('rounded-3xl bg-slate-100 p-4 dark:bg-neutral-900', className)} {...props} />;
}

export const Input = forwardRef<ComponentRef<typeof TextInput>, TextInputProps & { label?: string; className?: string }>(
  function Input({ label, className, ...props }, ref) {
    const { colors } = useTheme();
    return (
      <View className={cx('gap-1.5', className)}>
        {label && <AppText variant="caption" className="ml-1 font-medium">{label}</AppText>}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.muted}
          className="min-h-14 rounded-2xl bg-slate-100 px-4 text-base text-slate-900 dark:bg-neutral-900 dark:text-neutral-50"
          {...props}
        />
      </View>
    );
  },
);

export function IconButton({
  icon,
  onPress,
  label,
  className,
  ...rest
}: PressableProps & { icon: IconName; label: string; className?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      className={cx('h-12 w-12 items-center justify-center rounded-full active:opacity-60', className)}
      {...rest}
    >
      <Ionicons name={icon} size={24} color={colors.text} />
    </Pressable>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View className="flex-row rounded-2xl bg-slate-100 p-1 dark:bg-neutral-900">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            className={cx(
              'min-h-11 flex-1 items-center justify-center rounded-xl',
              active && 'bg-white shadow-sm dark:bg-neutral-800',
            )}
          >
            <Text
              className={cx(
                'text-sm font-semibold',
                active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-neutral-400',
              )}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
