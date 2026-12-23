import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

// Усі кнопки мають висоту ≥ 3rem (60px при 20px), тобто тач-ціль ≥ 48px.
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none select-none',
  {
    variants: {
      variant: {
        primary: 'bg-brand text-white hover:bg-brand-dark active:bg-brand-dark',
        secondary: 'bg-white text-brand border-2 border-brand hover:bg-brand-light',
        ghost: 'bg-transparent text-brand hover:bg-brand-light',
        dangerGhost: 'bg-transparent text-danger hover:bg-danger-bg',
        danger: 'bg-danger text-white hover:opacity-90',
        dangerOutline: 'bg-white text-danger border-2 border-danger hover:bg-danger-bg',
      },
      size: {
        default: 'min-h-touch px-5 py-2 text-base',
        // flex-wrap: якщо слово з іконкою не вміщається в рядок (360 px, 130 %: «Сфотографувати»),
        // іконка переходить над текст. Текст — 1,25rem, але не більше 7vw: на 390 px при 100 %
        // це ті самі 25 px, а на 360 px при 130 % — 25 px замість 32 (слово інакше ширше за кнопку).
        lg: 'min-h-[4.5rem] flex-wrap px-4 py-3 text-center text-[min(1.25rem,7vw)] leading-tight',
        icon: 'min-h-touch min-w-touch p-2',
      },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { variant: 'primary', size: 'default', block: false },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, block, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size, block }), className)} {...props} />
  ),
);
Button.displayName = 'Button';
