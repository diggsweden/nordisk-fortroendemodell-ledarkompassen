/** Stub for next-intl/navigation */
export const createNavigation = () => ({
  Link: "a",
  useRouter: () => ({
    push: () => {},
    replace: () => {},
  }),
  usePathname: () => "/",
  redirect: () => {},
});
