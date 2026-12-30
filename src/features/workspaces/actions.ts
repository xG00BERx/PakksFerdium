import PropTypes from 'prop-types';
import { createActionsFromDefinitions } from '../../actions/lib/actions';
import Workspace from './models/Workspace';

type WorkspaceArg = { workspace: Workspace };

interface WorkspaceActions {
  openWorkspaceSettings: () => void;
  toggleWorkspaceDrawer: () => void;
  deactivate: () => void;
  activate: (options: any) => void;
  edit: (workspaceArg: WorkspaceArg) => void;
  create: ({ name }: { name: string }) => void;
  delete: (workspaceArg: WorkspaceArg) => void;
  update: (workspaceArg: WorkspaceArg) => void;
  toggleKeepAllWorkspacesLoadedSetting: () => void;
  toggleKeepLoaded: (workspaceArg: WorkspaceArg) => void;
  reorder: (indexes: { oldIndex: number; newIndex: number }) => void;
  popOut: (
    options: WorkspaceArg & { position?: { x: number; y: number } },
  ) => void;
  dock: (options: WorkspaceArg & { index?: number }) => void;
}

export default createActionsFromDefinitions<WorkspaceActions>(
  {
    edit: {
      workspace: PropTypes.instanceOf(Workspace).isRequired,
    },
    create: {
      name: PropTypes.string.isRequired,
    },
    delete: {
      workspace: PropTypes.instanceOf(Workspace).isRequired,
    },
    update: {
      workspace: PropTypes.instanceOf(Workspace).isRequired,
    },
    activate: {
      workspace: PropTypes.instanceOf(Workspace).isRequired,
    },
    deactivate: {},
    toggleWorkspaceDrawer: {},
    openWorkspaceSettings: {},
    toggleKeepAllWorkspacesLoadedSetting: {},
    toggleKeepLoaded: {
      workspace: PropTypes.instanceOf(Workspace).isRequired,
    },
    reorder: {
      oldIndex: PropTypes.number.isRequired,
      newIndex: PropTypes.number.isRequired,
    },
    popOut: {
      workspace: PropTypes.instanceOf(Workspace).isRequired,
      position: PropTypes.object,
    },
    dock: {
      workspace: PropTypes.instanceOf(Workspace).isRequired,
      index: PropTypes.number,
    },
  },
  PropTypes.checkPropTypes,
);
