"""The Python half of the MolCrafts playground kernel.

The page's worker writes this package into ``site-packages`` and builds one
:class:`playground_kernel.kernel.Kernel` around a host object. The host is
the worker's JavaScript module ``_playground_host``; tests pass a fake.

Submodules:

* ``wire`` — JSON for messages to the page.
* ``streams`` — ``sys.stdout`` and ``sys.stderr``.
* ``display`` — IPython display publisher and display hook.
* ``comms`` — the ``comm`` package wired to the page (ipywidgets).
* ``rpc`` — calls from Python to the page's RPC router.
* ``packages`` — package installation at start-up. Imports no IPython.
* ``kernel`` — the kernel itself.

This module imports nothing, so ``packages`` can load before IPython does.
"""
