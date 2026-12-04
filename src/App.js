import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import SignIn from './pages/SignIn/SignIn';
import SignUp from './pages/SignUp/SignUp';
import EntryPage from './pages/EntryPage/EntryPage';
import ViewData from './pages/ViewData/ViewData';
import AbstractReport from './pages/AbstractReport/AbstractReport';
import SectionWiseReport from './pages/SectionWiseReport/SectionWiseReport';
import SingleSectionReport from './pages/SingleSectionReport/SingleSectionReport';
import SupplierReport from './pages/SupplierReport/SupplierReport';
import BillNumberSearch from './pages/BillNumberSearch/BillNumberSearch';
import Layout from './components/Layout/Layout';
import UpdateData from './pages/UpdateData/UpdateData';
import MasterDataManager from './pages/MasterDataManager/MasterDataManager';
import LastPurchasedReport from './pages/LastPurchasedReport/LastPurchasedReport';
import PriceComparison from './pages/PriceComparison/PriceComparison';
import BasicPriceReport from './pages/BasicPriceReport/BasicPriceReport';
import AIAssistant from './pages/AIAssistant/AIAssistant';
import ComparativeStatement from './pages/comparative-statement/ComparativeStatement';
import SteelEnquiryEntry from './pages/steel-enquiry-entry/SteelEnquiryEntry';

function App() {
  return (
    <Router>
      <Routes>
        {/* Routes WITHOUT Sidebar */}
        <Route path="/signin" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/" element={<Navigate to="/signin" replace />} />
        
        {/* Routes WITH Sidebar (wrapped in Layout) */}
        <Route element={<Layout />}>
          <Route path="/EntryPage" element={<EntryPage />} />
          <Route path="/view-data" element={<ViewData />} />
          <Route path="/update-data/:id" element={<UpdateData />} />
          <Route path="/abstract-report" element={<AbstractReport />} />
          <Route path="/section-wise-report" element={<SectionWiseReport />} />
          <Route path="/single-section-report" element={<SingleSectionReport />} />
          <Route path="/supplier-report" element={<SupplierReport />} />
          <Route path="/bill-search" element={<BillNumberSearch />} />
          <Route path="/manage-masters" element={<MasterDataManager />} />
          <Route path="/last-purchased-report" element={<LastPurchasedReport />} />
          <Route path="/Price-Comparison" element={<PriceComparison />} />
          <Route path="/basic-price-report" element={<BasicPriceReport />} />
          <Route path="/comparative-statement" element={<ComparativeStatement />} />
          <Route path="/steel-enquiry-entry" element={<SteelEnquiryEntry />} />
          <Route path="/ai-assistant" element={<AIAssistant />} />
        </Route>
      </Routes>
    </Router>
  );
}

export default App;
