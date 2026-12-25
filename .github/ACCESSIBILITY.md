# Accessibility

We want everyone to be able to use Huglead, including people who navigate with a keyboard, use a screen reader or magnifier, or are sensitive to motion.

Huglead has not been formally tested for accessibility, and we don't claim that it conforms to WCAG or any other standard.

## Supported environments

- **The website and account pages** are built for current versions of Chrome, Edge, Firefox and Safari. Our automated browser tests run only in Chromium, and none of them use a screen reader or other assistive technology.
- **Your leads** appear in the AI assistant you connect to Huglead. Its maker decides how accessible that assistant is.

Public pages have a "Skip to content" link, and the site cuts back animation when your system asks for reduced motion.

## Known limitations

This list comes from reading the code, not from testing, so expect barriers that aren't on it.

- Organization pages have no link to skip past the sidebar.
- There is only a light theme.
- The site is only in English.
- Paddle provides the checkout, and Cloudflare Turnstile provides the human check on sign-up and password reset. We can't fix barriers inside them, but tell us if one stops you.

## Report a barrier

Email [support@huglead.com](mailto:support@huglead.com) with the page, what you were trying to do and what got in the way. Your browser and any assistive technology you use help us reproduce it, but sharing them is up to you.

If you don't mind it being public, you can [open a bug report](https://github.com/huglead/huglead/issues/new?template=1-bug.yml) instead. We can't promise when a barrier will be fixed.
