import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
} from "@tanstack/react-router";
import { AdminPanel } from "./pages/AdminPanel";
import { GameScreen } from "./pages/GameScreen";
import { Launcher } from "./pages/Launcher";
import { TabletBooth } from "./pages/TabletBooth";

const rootRoute = createRootRoute({
  component: () => <Outlet />,
  notFoundComponent: () => <Navigate to="/" replace />,
});

const launcherRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: Launcher,
});

const gameRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/game",
  component: GameScreen,
});

const boothRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/booth",
  component: TabletBooth,
});

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin",
  component: AdminPanel,
});

const routeTree = rootRoute.addChildren([
  launcherRoute,
  gameRoute,
  boothRoute,
  adminRoute,
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
