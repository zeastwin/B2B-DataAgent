using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;

namespace EW_Assistant.Views.Processes
{
    public partial class ProcessAnalysisB2BSingleMachineView : UserControl
    {
        public ProcessAnalysisB2BSingleMachineView()
        {
            InitializeComponent();
        }

        internal WebView2 DashboardWebView => B2BWorkspaceWebView;

        internal ScrollViewer AiReportOuterScrollViewer => null;

        internal Popup AiConclusionPopupControl => null;

        internal Border AiConclusionPopupBorderControl => null;

        internal ScaleTransform AiConclusionPopupScaleTransform => null;

        private ProcessAnalysisView OwnerView => DataContext as ProcessAnalysisView;

        private void B2BWorkspaceWebView_Loaded(object sender, RoutedEventArgs e)
        {
            OwnerView?.ProcessSingleDashboardWebView_Loaded(sender, e);
        }

        private void B2BWorkspaceWebView_NavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            OwnerView?.ProcessSingleDashboardWebView_NavigationCompleted(sender, e);
        }

        private void B2BWorkspaceWebView_IsVisibleChanged(object sender, DependencyPropertyChangedEventArgs e)
        {
            OwnerView?.ProcessSingleDashboardWebView_IsVisibleChanged(sender, e);
        }

        private void B2BWorkspaceWebView_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            OwnerView?.ProcessSingleDashboardWebView_WebMessageReceived(sender, e);
        }
    }
}
