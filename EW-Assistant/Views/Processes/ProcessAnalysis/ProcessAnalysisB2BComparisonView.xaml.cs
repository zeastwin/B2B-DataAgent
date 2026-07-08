using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;

namespace EW_Assistant.Views.Processes
{
    public partial class ProcessAnalysisB2BComparisonView : UserControl
    {
        public ProcessAnalysisB2BComparisonView()
        {
            InitializeComponent();
        }

        internal WebView2 ComparisonDashboardWebView => B2BComparisonDashboardWebView;

        private ProcessAnalysisView OwnerView => DataContext as ProcessAnalysisView;

        private void OpenB2BComparisonDashboardDetail_Click(object sender, MouseButtonEventArgs e)
        {
            OwnerView?.OpenB2BComparisonDashboardDetail_Click(sender, e);
        }

        private void OpenB2BComparisonItemDetail_Click(object sender, MouseButtonEventArgs e)
        {
            OwnerView?.OpenB2BComparisonItemDetail_Click(sender, e);
        }

        private void B2BComparisonDashboardWebView_Loaded(object sender, RoutedEventArgs e)
        {
            OwnerView?.B2BComparisonDashboardWebView_Loaded(sender, e);
        }

        private void B2BComparisonDashboardWebView_NavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            OwnerView?.B2BComparisonDashboardWebView_NavigationCompleted(sender, e);
        }

        private void B2BComparisonDashboardWebView_IsVisibleChanged(object sender, DependencyPropertyChangedEventArgs e)
        {
            OwnerView?.B2BComparisonDashboardWebView_IsVisibleChanged(sender, e);
        }

        private void B2BComparisonDashboardWebView_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            OwnerView?.B2BComparisonDashboardWebView_WebMessageReceived(sender, e);
        }
    }
}
